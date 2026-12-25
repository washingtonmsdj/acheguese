import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { TerritorialSelector } from "@/core/location/components/TerritorialSelector";
import type { LocationGeocodingResult } from "@/core/location/services/LocationGeocodingService";
import "./residence.css";

interface ResidenceAddressFormCardProps {
  hasResidence: boolean;
  entryMode: "cep" | "manual";
  setEntryMode: (mode: "cep" | "manual") => void;
  isCepMode: boolean;
  postalCode: string;
  setPostalCode: (value: string) => void;
  formatCep: (value: string) => string;
  handleLookupCep: () => void;
  cepLookupStatus: "idle" | "loading" | "success" | "error";
  cepLookupMessage: string;
  territoryResolutionNeeded: boolean;
  shouldShowTerritorySection: boolean;
  locationId: string | null;
  selectedStateName: string | null;
  selectedCityName: string | null;
  territorySummary: string | null;
  handleTerritoryChange: (
    nextLocationId: string | null,
    locationData: {
      stateId: string;
      cityId: string;
      neighborhoodId: string;
      stateName: string;
      cityName: string;
      neighborhoodName: string;
    } | null,
  ) => void;
  shouldWarnUnmatchedCepNeighborhood: boolean;
  cepNeighborhoodCandidate: string;
  shouldShowLocalReferenceField: boolean;
  localNeighborhood: string;
  localNeighborhoodTouched: boolean;
  setLocalNeighborhoodTouched: (value: boolean) => void;
  setLocalNeighborhood: (value: string) => void;
  shouldShowPostalNeighborhoodField: boolean;
  shouldShowAddressFields: boolean;
  street: string;
  streetTouched: boolean;
  streetLookupStatus: "idle" | "loading" | "success" | "error";
  streetSuggestions: LocationGeocodingResult[];
  setStreetTouched: (value: boolean) => void;
  setStreet: (value: string) => void;
  setStreetSuggestions: (value: LocationGeocodingResult[]) => void;
  hasManualTerritorySelection: boolean;
  number: string;
  setNumber: (value: string) => void;
  complement: string;
  setComplement: (value: string) => void;
  onCancel: () => void;
  onSave: () => void;
}

export function ResidenceAddressFormCard({
  hasResidence,
  entryMode,
  setEntryMode,
  isCepMode,
  postalCode,
  setPostalCode,
  formatCep,
  handleLookupCep,
  cepLookupStatus,
  cepLookupMessage,
  territoryResolutionNeeded,
  shouldShowTerritorySection,
  locationId,
  selectedStateName,
  selectedCityName,
  territorySummary,
  handleTerritoryChange,
  shouldWarnUnmatchedCepNeighborhood,
  cepNeighborhoodCandidate,
  shouldShowLocalReferenceField,
  localNeighborhood,
  localNeighborhoodTouched,
  setLocalNeighborhoodTouched,
  setLocalNeighborhood,
  shouldShowPostalNeighborhoodField,
  shouldShowAddressFields,
  street,
  streetTouched,
  streetLookupStatus,
  streetSuggestions,
  setStreetTouched,
  setStreet,
  setStreetSuggestions,
  hasManualTerritorySelection,
  number,
  setNumber,
  complement,
  setComplement,
  onCancel,
  onSave,
}: ResidenceAddressFormCardProps) {
  const cepIncomplete = postalCode.replace(/\D/g, "").length !== 8;

  return (
    <form
      className="residence-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      <h2 className="mb-0 mt-0 text-lg font-semibold">
        {hasResidence ? "Editar endereço" : "Cadastrar endereço"}
      </h2>

      <fieldset className="residence-modes">
        <legend>Como prefere preencher?</legend>
        {(
          [
            ["cep", "Pelo CEP"],
            ["manual", "Escrevendo"],
          ] as const
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            aria-pressed={entryMode === mode}
            onClick={() => setEntryMode(mode)}
          >
            {label}
          </button>
        ))}
      </fieldset>

      {isCepMode ? (
        <div>
          <Label htmlFor="residence-cep">CEP</Label>
          <div className="flex gap-2">
            <Input
              id="residence-cep"
              inputMode="numeric"
              autoComplete="postal-code"
              value={postalCode}
              onChange={(e) => setPostalCode(formatCep(e.target.value))}
              placeholder="40000-000"
              maxLength={9}
            />
            <Button
              type="button"
              variant="outline"
              onClick={handleLookupCep}
              disabled={cepLookupStatus === "loading" || cepIncomplete}
              className="min-h-[3.125rem] shrink-0 rounded-xl px-5"
            >
              {cepLookupStatus === "loading" ? "Buscando…" : "Buscar"}
            </Button>
          </div>
          {cepLookupMessage ? (
            <p
              role={cepLookupStatus === "error" ? "alert" : "status"}
              className={
                cepLookupStatus === "error"
                  ? "residence-hint !text-destructive"
                  : "residence-hint"
              }
            >
              {cepLookupMessage}
            </p>
          ) : null}
          {territoryResolutionNeeded ? (
            <p className="residence-hint">
              Não achamos a cidade pelo CEP. Escolha o estado e a cidade abaixo.
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Segue montado quando escondido: o seletor guarda a cidade escolhida. */}
      <div hidden={!shouldShowTerritorySection}>
        <TerritorialSelector
          initialLocationId={locationId}
          onLocationChange={handleTerritoryChange}
          allowCityOnly={true}
          cityOnly={true}
          progressiveReveal={entryMode === "manual"}
          preferredStateName={selectedStateName}
          preferredCityName={selectedCityName}
          labels={{
            state: "Estado",
            city: "Cidade",
          }}
        />
        {territorySummary ? (
          <p className="residence-hint">{territorySummary}</p>
        ) : null}
        {shouldWarnUnmatchedCepNeighborhood ? (
          <p className="residence-hint">
            O CEP indica o bairro {cepNeighborhoodCandidate}, que ainda não faz
            parte do Achegue-se. Ele fica salvo só no seu endereço.
          </p>
        ) : null}
      </div>

      {shouldShowLocalReferenceField || shouldShowPostalNeighborhoodField ? (
        <div>
          <Label htmlFor="residence-neighborhood">
            {shouldShowPostalNeighborhoodField
              ? "Bairro"
              : "Localidade (se não achou seu bairro)"}
          </Label>
          <Input
            id="residence-neighborhood"
            value={localNeighborhood}
            onChange={(e) => {
              setLocalNeighborhoodTouched(true);
              setLocalNeighborhood(e.target.value);
            }}
            placeholder="Ex.: Chapada do Rio Vermelho"
            maxLength={80}
          />
          <p className="residence-hint">
            {localNeighborhood.trim() && !localNeighborhoodTouched
              ? "Preenchido pelo CEP. Corrija se estiver errado."
              : "Fica só no seu endereço."}
          </p>
        </div>
      ) : null}

      {shouldShowAddressFields ? (
        <>
          <div>
            <Label htmlFor="residence-street">Rua</Label>
            <Input
              id="residence-street"
              autoComplete="address-line1"
              value={street}
              onChange={(e) => {
                setStreetTouched(true);
                setStreet(e.target.value);
              }}
            />
            {streetLookupStatus === "loading" ? (
              <p className="residence-hint" role="status">Buscando ruas…</p>
            ) : null}
            {streetTouched && streetSuggestions.length > 0 ? (
              <ul className="residence-suggestions" aria-label="Sugestões de rua">
                {streetSuggestions.map((item) => (
                  <li
                    key={`${item.coordinates.latitude}-${item.coordinates.longitude}-${item.displayAddress}`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (item.systemAddress.street) setStreet(item.systemAddress.street);
                        if (item.systemAddress.neighborhood && !localNeighborhood.trim()) {
                          setLocalNeighborhood(item.systemAddress.neighborhood);
                        }
                        if (item.systemAddress.postalCode && !postalCode.trim()) {
                          setPostalCode(formatCep(item.systemAddress.postalCode));
                        }
                        setStreetSuggestions([]);
                      }}
                    >
                      <strong>{item.systemAddress.street ?? item.displayAddress}</strong>
                      {item.systemAddress.neighborhood ? (
                        <span>{item.systemAddress.neighborhood}</span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {street.trim().length > 0 && !selectedCityName ? (
              <p className="residence-hint">
                Escolha o estado e a cidade para ver sugestões de rua.
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="residence-number">Número</Label>
              <Input
                id="residence-number"
                value={number}
                onChange={(e) => setNumber(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="residence-complement">Complemento</Label>
              <Input
                id="residence-complement"
                value={complement}
                onChange={(e) => setComplement(e.target.value)}
                placeholder="Se tiver"
              />
            </div>
          </div>
        </>
      ) : null}

      {!isCepMode && !hasManualTerritorySelection ? (
        <p className="residence-hint">
          Escolha o estado e a cidade para continuar.
        </p>
      ) : null}

      <div className="flex gap-3">
        <Button type="submit" className="min-h-12 flex-1 rounded-full px-6 sm:flex-none">
          Salvar endereço
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          className="min-h-12 rounded-full px-5"
        >
          Cancelar
        </Button>
      </div>
    </form>
  );
}
