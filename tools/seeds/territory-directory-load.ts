/**
 * Carga das empresas do portal territorial em `business_data`.
 *
 * O portal (`src/app/pages/nordeste/territoryData.ts`) é a única fonte. Este
 * programa só GERA o SQL para revisão; nunca abre conexão nem executa nada.
 *
 * Uso:
 *   npx tsx tools/seeds/territory-directory-load.ts --custody-email=conta@dominio --out=/caminho/carga.sql
 *
 * Garantias da carga gerada:
 * - uma empresa já carregada nunca é alterada: rodar de novo só inclui as novas;
 * - nada é marcado como verificado e nenhum horário, nota ou WhatsApp é suposto;
 * - telefone entra no canal de contato visível só para quem tem conta;
 * - toda empresa entra como "sem responsável", pronta para o dono assumir;
 * - quem não fica em um dos bairros (ex.: cartório que só atende a região) não entra.
 */
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import {
  BUSINESSES,
  HOOD_LABELS,
  TERRITORY_DATA_EXPORTED_AT,
  type HoodSlug,
  type TerritoryBusiness,
} from "../../src/app/pages/nordeste/territoryData";
import {
  isBusinessSubcategory,
  type BusinessCategory,
} from "../../src/shared/taxonomy/businessCategories";
import { slugifyTerritory } from "../../src/shared/utils/slugify";

export const LOAD_SOURCE = "territory_directory_import";
const CITY_PATH = "/br/ba/salvador/";
const MAX_SLUG_LENGTH = 60;

/** Categoria do levantamento → categoria e segmento canônicos do banco. */
const CATEGORY_MAP: Readonly<Record<string, readonly [BusinessCategory, string]>> = {
  "Acarajé e baiana": ["restaurante", "Acarajé"],
  "Açaí e sorveteria": ["restaurante", "Açaí"],
  "Bar e petiscos": ["restaurante", "Bar"],
  "Café e padaria": ["restaurante", "Padaria"],
  "Comida japonesa": ["restaurante", "Comida japonesa"],
  "Doceria e confeitaria": ["restaurante", "Confeitaria"],
  "Espetinho e churrasco": ["restaurante", "Churrascaria"],
  "Lanchonete e hambúrguer": ["restaurante", "Lanchonete"],
  Pizzaria: ["restaurante", "Pizzaria"],
  "Restaurante e marmita": ["restaurante", "Restaurante"],
  Atacadão: ["mercado", "Atacado"],
  Açougue: ["mercado", "Açougue"],
  "Casa de frios": ["mercado", "Mercearia"],
  "Comércio varejista de bebidas": ["mercado", "Bebidas"],
  Gás: ["mercado", "Água e gás"],
  "Gás de cozinha": ["mercado", "Água e gás"],
  "Água mineral": ["mercado", "Água e gás"],
  Hortifruti: ["mercado", "Hortifruti"],
  Mercadinho: ["mercado", "Mercadinho"],
  Mercado: ["mercado", "Mercadinho"],
  Minimercado: ["mercado", "Mercadinho"],
  Mercearia: ["mercado", "Mercearia"],
  Supermercado: ["mercado", "Supermercado"],
  Farmácia: ["farmacia", "Drogaria"],
  "Clínica médica": ["saude", "Clínica médica"],
  "Clínica odontológica": ["saude", "Odontologia"],
  "Clínica oftalmológica": ["saude", "Oftalmologia"],
  "Clínica veterinária": ["saude", "Clínica veterinária"],
  "Laboratório de análises clínicas": ["saude", "Laboratório"],
  "Nutrição, saúde da mulher e estética": ["saude", "Nutrição"],
  Ótica: ["saude", "Ótica"],
  "Curso de idiomas": ["educacao", "Idiomas"],
  Educação: ["educacao", "Escola"],
  Escola: ["educacao", "Escola"],
  "Escola particular": ["educacao", "Escola"],
  "Assistência técnica de celular": ["servicos", "Assistência técnica"],
  "Assistência técnica de celular e acessórios": ["servicos", "Assistência técnica"],
  "Associação de moradores": ["servicos", "Associação"],
  "Casa lotérica": ["servicos", "Casa lotérica"],
  "Oficina mecânica": ["servicos", "Oficina mecânica"],
  "Pet shop": ["servicos", "Pet shop"],
  "Salão de beleza": ["servicos", "Beleza e estética"],
  Academia: ["lazer", "Academia"],
  "Artigos infantis": ["outros", "Moda infantil"],
  Calçados: ["outros", "Calçados"],
  "Centro comercial": ["outros", "Centro comercial"],
  Cosméticos: ["outros", "Perfumaria e cosméticos"],
  "Depósito de materiais de construção e bebidas": ["outros", "Materiais de construção"],
  Iluminação: ["outros", "Iluminação"],
  "Loja de variedades": ["outros", "Loja de variedades"],
  "Materiais de construção": ["outros", "Materiais de construção"],
  "Moda feminina": ["outros", "Vestuário"],
  "Moda feminina, masculina e infantil": ["outros", "Vestuário"],
  "Móveis e eletrodomésticos": ["outros", "Móveis"],
  Vestuário: ["outros", "Vestuário"],
};

/** Exceções por id, onde a categoria do levantamento é genérica demais. */
const CATEGORY_BY_ID: Readonly<Record<number, readonly [BusinessCategory, string]>> = {
  202: ["restaurante", "Lanchonete"], // SP Salgados, no levantamento como "Outros"
};

const HOOD_PREPOSITION: Readonly<Record<Exclude<HoodSlug, "complexo">, string>> = {
  "nordeste-de-amaralina": "no",
  "santa-cruz": "em",
  "vale-das-pedrinhas": "no",
  "chapada-do-rio-vermelho": "na",
};

export interface DirectoryLoadRow {
  listing_id: string;
  name: string;
  slug: string;
  category: BusinessCategory;
  subcategory: string;
  description: string;
  location_path: string;
  neighborhood: string;
  address: string;
  street: string | null;
  number: string | null;
  complement: string | null;
  phone: string | null;
  instagram: string | null;
  website: string | null;
}

const STREET_PREFIX = /^(?:Rua|R\.|Av\.|Avenida|Travessa|\d+ª Travessa)\s/u;
const STREET_NUMBER = /^(\d+(?:\s?[A-Z]|-[A-Z])?)(?:\s+(.*))?$/u;

/** "Rua X, 12, 1º andar" → rua, número e complemento; o que não é endereço fica vazio. */
export function splitAddress(address: string): Pick<DirectoryLoadRow, "street" | "number" | "complement"> {
  const [street, second = "", ...rest] = address.trim().split(/,\s*/u);
  const streetName = /^([^(]+?)\s*(\(.*)?$/u.exec(street)?.[1];
  if (!streetName || !STREET_PREFIX.test(streetName)) {
    return { street: null, number: null, complement: null };
  }
  const numbered = STREET_NUMBER.exec(second);
  const complement = (numbered ? [numbered[2] ?? "", ...rest] : [second, ...rest])
    .filter(Boolean)
    .join(", ");
  return { street: streetName, number: numbered?.[1] ?? null, complement: complement || null };
}

function slugFor(name: string): string {
  const slug = slugifyTerritory(name);
  if (slug.length <= MAX_SLUG_LENGTH) return slug;
  return slug.slice(0, slug.lastIndexOf("-", MAX_SLUG_LENGTH));
}

export function buildDirectoryLoad(businesses: readonly TerritoryBusiness[]): {
  rows: DirectoryLoadRow[];
  outsideHoods: TerritoryBusiness[];
} {
  const rows: DirectoryLoadRow[] = [];
  const outsideHoods: TerritoryBusiness[] = [];
  const slugs = new Set<string>();

  for (const business of businesses) {
    if (business.hood === "complexo") {
      outsideHoods.push(business);
      continue;
    }
    const mapped = CATEGORY_BY_ID[business.id] ?? CATEGORY_MAP[business.category];
    if (!mapped || !isBusinessSubcategory(mapped[0], mapped[1])) {
      throw new Error(`Categoria sem correspondência: ${business.id} "${business.category}"`);
    }
    const [category, subcategory] = mapped;
    const neighborhood = HOOD_LABELS[business.hood];
    const baseSlug = slugFor(business.name);
    const slug = slugs.has(baseSlug) ? `${baseSlug}-${business.id}` : baseSlug;
    slugs.add(slug);

    rows.push({
      listing_id: `nordeste:${business.id}`,
      name: business.name,
      slug,
      category,
      subcategory,
      description: `${subcategory} ${HOOD_PREPOSITION[business.hood]} ${neighborhood}, Salvador.`,
      location_path: `${CITY_PATH}${business.hood}`,
      neighborhood,
      address: business.address,
      ...splitAddress(business.address),
      phone: business.phone || null,
      instagram: business.instagram || null,
      website: business.website || null,
    });
  }
  return { rows, outsideHoods };
}

function sqlText(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function renderDirectoryLoadSql(
  rows: readonly DirectoryLoadRow[],
  custodyEmail: string,
): string {
  const payload = JSON.stringify(rows, null, 1);
  if (payload.includes("$carga$")) throw new Error("Conteúdo incompatível com o delimitador SQL.");

  return `-- GERADO por tools/seeds/territory-directory-load.ts. Não editar à mão.
-- ${rows.length} empresas do portal territorial (levantamento de ${TERRITORY_DATA_EXPORTED_AT}).
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $do$
DECLARE
  v_owner uuid;
  v_owners int;
  v_profile uuid;
  v_business uuid;
  v_address uuid;
  v_location uuid;
  v_slug text;
  v_new int := 0;
  v_kept int := 0;
  item record;
BEGIN
  SELECT count(*), min(id::text)::uuid INTO v_owners, v_owner
  FROM auth.users
  WHERE lower(email) = lower(${sqlText(custodyEmail)}) AND deleted_at IS NULL;
  IF v_owners <> 1 THEN
    RAISE EXCEPTION 'directory_load_requires_one_custody_account';
  END IF;

  FOR item IN
    SELECT * FROM jsonb_to_recordset($carga$${payload}$carga$::jsonb) AS r(
      listing_id text, name text, slug text, category text, subcategory text,
      description text, location_path text, neighborhood text, address text,
      street text, number text, complement text, phone text, instagram text, website text
    )
  LOOP
    IF EXISTS (
      SELECT 1 FROM public.business_data
      WHERE metadata->>'territory_listing_id' = item.listing_id
    ) THEN
      v_kept := v_kept + 1;
      CONTINUE;
    END IF;

    SELECT id INTO v_location FROM public.locations
    WHERE geographic_path = item.location_path AND status = 'active';
    IF v_location IS NULL THEN
      RAISE EXCEPTION 'directory_load_location_missing: %', item.location_path;
    END IF;

    v_slug := item.slug;
    IF EXISTS (
      SELECT 1 FROM public.profiles
      WHERE slug = v_slug OR username = v_slug OR handle = v_slug
    ) THEN
      v_slug := item.slug || '-' || split_part(item.listing_id, ':', 2);
    END IF;

    INSERT INTO public.profiles (
      user_id, profile_type, name, display_name, handle, username, slug,
      location_id, main_territory_location_id, city, state, is_active, is_public
    ) VALUES (
      v_owner, 'business', item.name, item.name, v_slug, v_slug, v_slug,
      v_location, v_location, 'Salvador', 'BA', true, true
    ) RETURNING id INTO v_profile;

    INSERT INTO public.profile_members (profile_id, user_id, role, invited_by, is_active)
    VALUES (v_profile, v_owner, 'owner', v_owner, true)
    ON CONFLICT (profile_id, user_id) DO NOTHING;

    v_address := NULL;
    IF item.street IS NOT NULL THEN
      INSERT INTO public.addresses (
        location_id, street, number, complement, address_type, is_verified
      ) VALUES (
        v_location, item.street, item.number, item.complement,
        CASE WHEN item.number IS NULL THEN 'approximate' ELSE 'exact' END, false
      ) RETURNING id INTO v_address;
    END IF;

    INSERT INTO public.business_data (
      profile_id, business_name, slug, category, subcategory, description,
      instagram, website, address, business_address, business_city, business_state,
      location_id, address_id, status, business_role, is_verified, can_post_vagas, metadata
    ) VALUES (
      v_profile, item.name, v_slug, item.category, item.subcategory, item.description,
      item.instagram, item.website, item.address, item.address, 'Salvador', 'BA',
      v_location, v_address, 'active', 'standalone', false, false,
      jsonb_build_object(
        'source', ${sqlText(LOAD_SOURCE)},
        'source_exported_at', ${sqlText(TERRITORY_DATA_EXPORTED_AT)},
        'territory_listing_id', item.listing_id,
        'custody_status', 'directory_unclaimed',
        'business_address', item.address,
        'neighborhood', item.neighborhood,
        'city', 'Salvador',
        'state', 'BA'
      )
    ) RETURNING id INTO v_business;

    IF item.phone IS NOT NULL THEN
      INSERT INTO private.entity_contact_channels (
        business_id, channel_type, channel_value, visibility
      ) VALUES (v_business, 'phone', item.phone, 'authenticated');
    END IF;

    INSERT INTO public.business_profile_fact_provenance (
      business_id, field_code, value_jsonb, source_kind, evidence_note,
      observed_at, verification_state
    )
    SELECT v_business, fact.code, to_jsonb(fact.value), 'platform_import',
      'Levantamento do Complexo do Nordeste de Amaralina',
      ${sqlText(TERRITORY_DATA_EXPORTED_AT)}::timestamptz, 'observed'
    FROM (VALUES
      ('business.name', item.name),
      ('business.address', item.address),
      ('business.category', item.category),
      ('business.instagram', item.instagram),
      ('business.website', item.website)
    ) AS fact(code, value)
    WHERE fact.value IS NOT NULL;

    v_new := v_new + 1;
  END LOOP;

  RAISE NOTICE 'directory_load: % novas, % já existentes', v_new, v_kept;
END
$do$;

COMMIT;
`;
}

function main(): void {
  const arg = (name: string) =>
    process.argv.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3);
  const custodyEmail = arg("custody-email");
  const out = arg("out");
  if (!custodyEmail || !out) {
    throw new Error("Informe --custody-email= e --out=.");
  }
  const { rows, outsideHoods } = buildDirectoryLoad(BUSINESSES);
  writeFileSync(out, renderDirectoryLoadSql(rows, custodyEmail));
  process.stdout.write(`${rows.length} empresas em ${out}\n`);
  for (const business of outsideHoods) {
    process.stdout.write(`fora dos bairros, não entra: ${business.id} ${business.name}\n`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
