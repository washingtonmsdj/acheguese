import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { useAppUrls } from "@/core/routing/hooks";
import { Button } from "@/shared/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/shared/components/ui/sheet";
import { useSessionContext } from "@/core/session";
import {
  useDeliveryDestination,
  useGastronomyCart,
  useGastronomyCheckout,
} from "../hooks";
import {
  applyFulfillmentToCart,
  buildCheckoutDeliveryAddress,
  buildCheckoutOrderNotes,
  getEnabledFulfillmentModes,
  isCashChangeForValid,
  isCheckoutSubmitDisabled,
  isPlatformCourierUnavailableForCheckout,
  isStructuredDeliveryDestinationReady,
  normalizeFulfillmentMode,
  requiresDeliveryDestination as requiresDeliveryAddressForFulfillment,
  resolveCheckoutOpeningGate,
  resolveCheckoutPaymentOptions,
  type GastronomyFulfillmentMode,
} from "../checkout/checkoutRules";
import {
  CheckoutCartItemsSection,
  CheckoutDeliveryAddressFields,
  CheckoutFulfillmentSelector,
  CheckoutOrderNotesField,
  CheckoutPaymentSelector,
  CheckoutTotalsSummary,
} from "../checkout/CheckoutSections";
import { DeliveryAreaService } from "@/core/business/services/GastronomyDeliveryAreaService";
import type { OrderRecord } from "@/core/mobility/delivery/order/types";
import { resolveEligibilityDeliveryFee } from "../checkout/eligibilityDeliveryFee";
import { formatBrl } from "../utils/currency";
import type { GastronomyBusiness } from "../types/gastronomy";
import { GastronomyDeliveryDestinationPanel } from "./GastronomyDeliveryDestinationPanel";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

interface Props {
  business: GastronomyBusiness;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOrderCreated?: (order: OrderRecord) => void;
}

export function GastronomyCheckoutSheet({
  business,
  open,
  onOpenChange,
  onOrderCreated,
}: Props) {
  const {
    cart,
    hasCart,
    minimumOrderReached,
    minimumOrderRemaining,
    removeItem,
  } = useGastronomyCart(business);
  const { checkout, isSubmitting, hasActiveProfile } = useGastronomyCheckout();
  const { user, activeProfile } = useSessionContext();
  const navigate = useNavigate();
  const appUrls = useAppUrls();
  const [paymentMethod, setPaymentMethod] = useState<string>("pix");
  const [cashChangeFor, setCashChangeFor] = useState("");
  const [customerNotes, setCustomerNotes] = useState("");
  const [streetNumber, setStreetNumber] = useState("");
  const [complement, setComplement] = useState("");
  const [referencePoint, setReferencePoint] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [fulfillmentMode, setFulfillmentMode] =
    useState<GastronomyFulfillmentMode>(() =>
      normalizeFulfillmentMode(business, cart.fulfillment_mode),
    );
  const deliveryDestinationManager = useDeliveryDestination({
    userId: user?.id ?? activeProfile?.userId,
    resolved: null,
    autoRequestLocation: false,
    navigateOnSavedResidenceApply: false,
    allowGpsDestination: false,
  });
  const {
    deliveryDestination,
    showDestinationEditor,
    destinationAddressQuery,
    destinationErrorMessage,
    isResolvingDestinationAddress,
    isLocatingUser,
    destinationSourceLabel,
    savedResidenceLabel,
    hasSavedResidence,
    setShowDestinationEditor,
    setDestinationAddressQuery,
    handleActivateLocation,
    handleSubmitAddressDestination,
    handleUseSavedResidence,
  } = deliveryDestinationManager;
  const effectiveDeliveryDestination =
    deliveryDestination?.source === "gps" ? null : deliveryDestination;
  const effectiveDestinationSourceLabel = effectiveDeliveryDestination
    ? destinationSourceLabel
    : null;

  const availableFulfillmentModes = useMemo(
    () => getEnabledFulfillmentModes(business),
    [business],
  );
  useEffect(() => {
    setFulfillmentMode((current) =>
      normalizeFulfillmentMode(business, current),
    );
  }, [business]);
  // Onda 292A: taxa autoritativa da area (elegibilidade), como a
  // superficie em pagina ja aplica. Sem ela a folha cobrava a taxa
  // generica do perfil mesmo com taxa de bairro diferente.
  const [deliveryFeeOverride, setDeliveryFeeOverride] = useState<number | null>(
    null,
  );
  const checkoutCart = useMemo(() => {
    const baseCart = applyFulfillmentToCart(cart, business, fulfillmentMode);
    if (fulfillmentMode !== "delivery" || deliveryFeeOverride === null) {
      return baseCart;
    }
    return {
      ...baseCart,
      delivery_fee: deliveryFeeOverride,
      total: baseCart.subtotal + deliveryFeeOverride,
    };
  }, [business, cart, deliveryFeeOverride, fulfillmentMode]);
  const requiresDeliveryDestination =
    requiresDeliveryAddressForFulfillment(fulfillmentMode);
  const hasDeliveryDestination = Boolean(effectiveDeliveryDestination);

  useEffect(() => {
    if (!effectiveDeliveryDestination) return;
    setStreetNumber(effectiveDeliveryDestination.number ?? "");
    setComplement(effectiveDeliveryDestination.complement ?? "");
    setReferencePoint(effectiveDeliveryDestination.reference ?? "");
  }, [effectiveDeliveryDestination]);

  useEffect(() => {
    if (!activeProfile) return;
    setRecipientName(
      (current) =>
        current || activeProfile.displayName || activeProfile.name || "",
    );
    setRecipientPhone((current) => current || activeProfile.phone || "");
  }, [activeProfile]);

  const structuredDeliveryReady = useMemo(
    () =>
      isStructuredDeliveryDestinationReady(
        effectiveDeliveryDestination,
        streetNumber,
      ),
    [effectiveDeliveryDestination, streetNumber],
  );

  const deliveryAddress = useMemo(() => {
    if (!requiresDeliveryDestination) return undefined;
    return buildCheckoutDeliveryAddress(effectiveDeliveryDestination, {
      streetNumber,
      complement,
      referencePoint,
      recipientName,
      recipientPhone,
    });
  }, [
    complement,
    effectiveDeliveryDestination,
    recipientName,
    recipientPhone,
    referencePoint,
    requiresDeliveryDestination,
    streetNumber,
  ]);

  // Destino ou modo novos invalidam a taxa da area ja resolvida: ela
  // pertencia ao bairro anterior, nao ao atual.
  useEffect(() => {
    setDeliveryFeeOverride(null);
  }, [effectiveDeliveryDestination, fulfillmentMode]);

  const platformCourierUnavailable = isPlatformCourierUnavailableForCheckout(
    business,
    fulfillmentMode,
  );
  const paymentOptions = useMemo(
    () => resolveCheckoutPaymentOptions(business, fulfillmentMode),
    [business, fulfillmentMode],
  );
  const openingGate = resolveCheckoutOpeningGate(business);
  const isCheckoutDisabled = isCheckoutSubmitDisabled({
    openingState: openingGate.state,
    hasCart,
    minimumOrderReached,
    isSubmitting,
    hasActiveProfile,
    availableFulfillmentModes,
    platformCourierUnavailable,
    requiresDeliveryDestination,
    hasDeliveryDestination,
    structuredDeliveryReady,
    cashChangeValid: isCashChangeForValid({ paymentMethod, cashChangeFor, total: checkoutCart.total }),
    hasPaymentOption: paymentOptions.length > 0,
  });

  useEffect(() => {
    if (!paymentOptions.some((option) => option.value === paymentMethod)) {
      setPaymentMethod(paymentOptions[0]?.value ?? "");
    }
  }, [paymentMethod, paymentOptions]);

  useEffect(() => {
    if (!open || !requiresDeliveryDestination) return;
    if (!hasSavedResidence) return;
    if (deliveryDestination && deliveryDestination.source !== "gps") return;
    void handleUseSavedResidence();
  }, [
    deliveryDestination,
    handleUseSavedResidence,
    hasSavedResidence,
    open,
    requiresDeliveryDestination,
  ]);

  const handleSubmit = async () => {
    // Recheca na confirmacao: a loja pode fechar com a folha aberta.
    const gateNow = resolveCheckoutOpeningGate(business);
    if (!gateNow.canOrder) {
      toast.error(gateNow.message ?? "Loja fechada agora.", {
        position: "top-center",
      });
      return;
    }
    try {
      let submitCart = checkoutCart;

      // Onda 292A: conferir a area antes de cobrar. Erro/inelegivel
      // nao vira pedido; taxa da area diferente da exibida atualiza o
      // total na tela e exige nova confirmacao (sem surpresa no valor).
      if (
        requiresDeliveryDestination &&
        deliveryAddress?.neighborhood &&
        deliveryAddress.city &&
        deliveryAddress.state
      ) {
        const eligibilityResult = await DeliveryAreaService.checkEligibility(
          business.business_data_id,
          deliveryAddress.neighborhood,
          deliveryAddress.city,
          deliveryAddress.state,
          checkoutCart.total,
        );

        if (eligibilityResult.error || !eligibilityResult.data) {
          toast.error(
            eligibilityResult.error ||
              "Não foi possível validar a área de entrega agora.",
          );
          return;
        }

        if (!eligibilityResult.data.is_eligible) {
          toast.error(
            eligibilityResult.data.message ||
              "Este endereço está fora da área de entrega deste estabelecimento.",
          );
          return;
        }

        const resolution = resolveEligibilityDeliveryFee(
          checkoutCart,
          eligibilityResult.data.delivery_fee,
        );
        if (!resolution) {
          toast.error(
            "Não foi possível confirmar a taxa de entrega da sua área. Tente novamente.",
          );
          return;
        }

        if (resolution.feeChanged) {
          setDeliveryFeeOverride(resolution.cart.delivery_fee);
          toast.error(
            `A taxa de entrega da sua área é ${formatBrl(resolution.cart.delivery_fee)}. ` +
              "Revise o total do pedido e confirme novamente.",
          );
          return;
        }

        submitCart = resolution.cart;
      }

      const order = await checkout({
        business,
        cart: submitCart,
        fulfillment_mode: fulfillmentMode,
        payment_method: paymentMethod,
        notes: buildCheckoutOrderNotes({
          paymentMethod,
          cashChangeFor,
          customerNotes,
          deliveryDestination: requiresDeliveryDestination
            ? effectiveDeliveryDestination
            : null,
          streetNumber,
          complement,
          referencePoint,
        }),
        deliveryAddress,
      });

      onOrderCreated?.(order);
      onOpenChange(false);
      setCustomerNotes("");
      setCashChangeFor("");
      toast.success(`Pedido ${order.id.slice(0, 8)} criado com sucesso.`, {
        position: "top-center",
      });
    } catch (error) {
      const message =
        getFriendlyErrorMessage(error, "Falha ao concluir o pedido.");
      toast.error(message);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>Revisar pedido</SheetTitle>
          <SheetDescription>
            O pagamento acontece direto com o estabelecimento. O app registra o
            pedido e acompanha a operacao combinada com a loja.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-6 space-y-6">
          <CheckoutFulfillmentSelector
            availableFulfillmentModes={availableFulfillmentModes}
            fulfillmentMode={fulfillmentMode}
            onFulfillmentModeChange={setFulfillmentMode}
            platformCourierUnavailable={platformCourierUnavailable}
            surface="sheet"
          />

          <CheckoutCartItemsSection
            items={checkoutCart.items}
            onRemoveItem={removeItem}
            surface="sheet"
          />

          <CheckoutPaymentSelector
            paymentOptions={paymentOptions}
            paymentMethod={paymentMethod}
            cashChangeFor={cashChangeFor}
            onPaymentMethodChange={setPaymentMethod}
            onCashChangeForChange={setCashChangeFor}
            surface="sheet"
          />

          <section className="space-y-3">
            {requiresDeliveryDestination && (
              <GastronomyDeliveryDestinationPanel
                destinationLabel={effectiveDeliveryDestination?.label ?? null}
                destinationSourceLabel={effectiveDestinationSourceLabel}
                isEditing={showDestinationEditor}
                addressQuery={destinationAddressQuery}
                isResolvingAddress={isResolvingDestinationAddress}
                isLocatingUser={isLocatingUser}
                hasSavedAddressOption={hasSavedResidence}
                savedAddressLabel={savedResidenceLabel}
                isAuthenticated={Boolean(user)}
                errorMessage={destinationErrorMessage}
                onAddressQueryChange={setDestinationAddressQuery}
                onSubmitAddress={handleSubmitAddressDestination}
                onUseCurrentLocation={handleActivateLocation}
                onUseSavedAddress={handleUseSavedResidence}
                onOpenEditor={() => setShowDestinationEditor(true)}
                onCloseEditor={() => setShowDestinationEditor(false)}
                onGoToLogin={() => {
                  navigate(appUrls.auth.login);
                }}
                showCurrentLocationAction={false}
              />
            )}

            {requiresDeliveryDestination && (
              <CheckoutDeliveryAddressFields
                idPrefix="sheet"
                deliveryDestination={effectiveDeliveryDestination}
                streetNumber={streetNumber}
                complement={complement}
                referencePoint={referencePoint}
                recipientName={recipientName}
                recipientPhone={recipientPhone}
                onStreetNumberChange={setStreetNumber}
                onComplementChange={setComplement}
                onReferencePointChange={setReferencePoint}
                onRecipientNameChange={setRecipientName}
                onRecipientPhoneChange={setRecipientPhone}
              />
            )}

            <CheckoutOrderNotesField
              id="sheet-order-notes"
              value={customerNotes}
              onChange={setCustomerNotes}
              placeholder="Ex.: interfone 12, troco para 100, entregar na portaria."
            />
          </section>

          <CheckoutTotalsSummary
            cart={checkoutCart}
            minimumOrderRemaining={minimumOrderRemaining}
            requiresDeliveryDestination={requiresDeliveryDestination}
            hasDeliveryDestination={hasDeliveryDestination}
            structuredDeliveryReady={structuredDeliveryReady}
            hasActiveProfile={hasActiveProfile}
            surface="sheet"
          />
        </div>

        {openingGate.message ? (
          <p role="alert" className="mt-6 text-sm font-medium text-destructive">
            {openingGate.message}
          </p>
        ) : null}
        <SheetFooter className="mt-6">
          <Button
            type="button"
            className="w-full"
            size="lg"
            disabled={isCheckoutDisabled}
            onClick={handleSubmit}
          >
            {isSubmitting ? "Criando pedido..." : "Confirmar pedido"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
