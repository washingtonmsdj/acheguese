/**
 * AddressInput Component (AAA)
 * 
 * Input reutilizável para endereços com:
 * - Geocoding automático
 * - Botão GPS integrado
 * - Validação visual
 * - Feedback de loading
 * - Acessibilidade WCAG AAA
 * 
 * @module mobility/components/ride-request/AddressInput
 */
import { logger } from '@/shared/utils/logger';
import React, { memo, useCallback, forwardRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MOTION_DURATION_S } from '@/shared/constants/motion';
import { MapPin, Navigation, X, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { cn } from '@/shared/utils/cn';
import { useAddressInput } from '@/modules/mobility/hooks/useAddressInput';
import type { AddressInputResult } from '@/modules/mobility/hooks/useAddressInput';
export interface AddressInputProps {
  /** Label do campo */
  label: string;
  /** Placeholder */
  placeholder?: string;
  /** Valor inicial */
  value?: string;
  /** Callback quando endereço é validado */
  onValidated?: (result: AddressInputResult) => void;
  /**
   * O texto mudou depois de validado (ou foi limpo). Quem guarda o endereço
   * precisa descartar as coordenadas antigas, senão o pedido sai para o
   * lugar errado.
   */
  onInvalidated?: () => void;
  /** Callback quando há erro */
  onError?: (error: string) => void;
  /** Mostrar botão GPS */
  showGPS?: boolean;
  /** Auto-capturar GPS ao montar */
  autoCaptureGPS?: boolean;
  /** Ícone customizado */
  icon?: React.ReactNode;
  /** Cor do ícone */
  iconColor?: string;
  /** Classe CSS adicional */
  className?: string;
  /** Desabilitado */
  disabled?: boolean;
  /** Obrigatório */
  required?: boolean;
  /** Sem moldura própria: o campo mora dentro de outro cartão. */
  plain?: boolean;
  /** ID para acessibilidade */
  id?: string;
}

/**
 * Input de endereço com geocoding e GPS integrados
 * 
 * @example
 * ```tsx
 * <AddressInput
 *   label="Origem"
 *   placeholder="Digite o endereço de origem"
 *   showGPS
 *   autoCaptureGPS
 *   onValidated={(result) => logger.debug('Validado:', result)}
 *   icon={<MapPin className="h-4 w-4" />}
 *   iconColor="text-primary"
 * />
 * ```
 */
export const AddressInput = memo(
  forwardRef<HTMLInputElement, AddressInputProps>(function AddressInput(
    {
      label,
      placeholder = 'Digite o endereço',
      value: initialValue,
      onValidated,
      onInvalidated,
      onError,
      showGPS = true,
      autoCaptureGPS = false,
      icon = <MapPin className="h-4 w-4" />,
      iconColor = 'text-primary',
      className,
      disabled = false,
      required = false,
      plain = false,
      id,
    },
    ref
  ) {
    const addressInput = useAddressInput({
      onValidated,
      onError,
      autoGeocodeOnBlur: true,
    });
    const {
      captureGPS,
      setText: setAddressText,
      text: addressText,
    } = addressInput;
    
    const autoCaptureAttemptedRef = React.useRef(false);

    // Auto-capturar GPS uma única vez quando o campo nasce sem valor inicial.
    React.useEffect(() => {
      if (!autoCaptureGPS || initialValue || autoCaptureAttemptedRef.current) return;
      autoCaptureAttemptedRef.current = true;
      void captureGPS();
    }, [autoCaptureGPS, initialValue, captureGPS]);
    
    // Projetar o valor inicial sem competir com a captura automática de GPS.
    React.useEffect(() => {
      if (initialValue && !addressText) {
        setAddressText(initialValue);
      }
    }, [initialValue, addressText, setAddressText]);
    
    const handleBlur = useCallback(() => {
      if (addressInput.text.trim() && !addressInput.isValid && !addressInput.isLoading) {
        addressInput.geocode();
      }
    }, [addressInput]);
    
    const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (addressInput.text.trim() && !addressInput.isValid) {
          addressInput.geocode();
        }
      }
    }, [addressInput]);
    
    const isLoading = addressInput.isLoading || addressInput.isGeocodingGPS;
    const showValidIcon = addressInput.isValid && !isLoading;
    const showErrorIcon = addressInput.text.trim() && !addressInput.isValid && !isLoading;
    
    return (
      <div className={cn(plain ? 'space-y-0' : 'space-y-1.5', className)}>
        {/* Label */}
        <Label
          htmlFor={id}
          className={cn(
            'flex items-center gap-1.5 text-muted-foreground',
            plain ? 'text-sm font-normal' : 'text-xs',
          )}
        >
          {plain ? null : (
            <span className={cn('flex-shrink-0', iconColor)}>
              {icon}
            </span>
          )}
          <span>{label}</span>
          {required && !plain && <span className="text-destructive">*</span>}
        </Label>
        
        {/* Input Container */}
        <div className="relative">
          <Input
            ref={ref}
            id={id}
            value={addressInput.text}
            onChange={(e) => {
              addressInput.setText(e.target.value);
              onInvalidated?.();
            }}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            placeholder={isLoading ? 'Carregando...' : placeholder}
            className={cn(
              'bg-secondary/50 border-border text-foreground placeholder:text-muted-foreground pr-24 transition-all',
              addressInput.isValid && 'border-success/50 focus:border-success',
              showErrorIcon && 'border-destructive/50 focus:border-destructive',
              plain && (addressInput.text ? 'pr-9' : 'pr-20'),
              plain &&
                'h-7 truncate rounded-none border-0 bg-transparent py-0 pl-0 text-base font-medium shadow-none placeholder:font-normal focus-visible:ring-0 focus-visible:ring-offset-0',
            )}
            disabled={disabled || isLoading}
            required={required}
            aria-label={label}
            aria-invalid={showErrorIcon}
            aria-describedby={showErrorIcon ? `${id}-error` : undefined}
          />
          
          {/* Right Icons */}
          <div
            className={cn(
              'absolute top-1/2 flex -translate-y-1/2 items-center gap-1',
              plain ? 'right-0' : 'right-2',
            )}
          >
            {/* Loading Spinner */}
            <AnimatePresence>
              {isLoading && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  transition={{ duration: MOTION_DURATION_S.fast }}
                >
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                </motion.div>
              )}
            </AnimatePresence>
            
            {/* Valid Icon */}
            <AnimatePresence>
              {showValidIcon && !plain && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  transition={{ duration: MOTION_DURATION_S.fast }}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                </motion.div>
              )}
            </AnimatePresence>
            
            {/* Error Icon */}
            <AnimatePresence>
              {showErrorIcon && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  transition={{ duration: MOTION_DURATION_S.fast }}
                >
                  <AlertCircle className="h-3.5 w-3.5 text-destructive" />
                </motion.div>
              )}
            </AnimatePresence>
            
            {/* Clear Button */}
            {addressInput.text && !isLoading && (
              <motion.button
                type="button"
                onClick={() => {
                  addressInput.clear();
                  onInvalidated?.();
                }}
                className={cn(
                  'text-muted-foreground hover:text-foreground transition-colors',
                  plain && 'grid h-9 w-9 place-items-center -mr-2.5',
                )}
                aria-label="Limpar endereço"
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
              >
                <X className="h-3.5 w-3.5" />
              </motion.button>
            )}
            
            {/* GPS Button */}
            {showGPS && !(plain && addressInput.text) && (
              <motion.button
                type="button"
                onClick={addressInput.captureGPS}
                disabled={isLoading}
                className={cn(
                  'flex items-center gap-1 font-medium px-2 py-1 rounded-lg transition-all',
                  plain ? 'min-h-9 text-sm' : 'text-[0.65rem]',
                  addressInput.hasGPS
                    ? 'text-success bg-success/10'
                    : 'text-primary bg-primary/10 hover:bg-primary/20',
                  isLoading && 'opacity-50 cursor-not-allowed',
                )}
                aria-label="Usar minha localização"
                whileHover={!isLoading ? { scale: 1.05 } : undefined}
                whileTap={!isLoading ? { scale: 0.95 } : undefined}
              >
                <Navigation className="h-3 w-3" />
                {addressInput.hasGPS ? 'GPS ✓' : 'GPS'}
              </motion.button>
            )}
          </div>
        </div>
        
        {/* Error Message */}
        <AnimatePresence>
          {showErrorIcon && (
            <motion.p
              id={`${id}-error`}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="text-xs text-destructive"
              role="alert"
            >
              Não achamos esse endereço na área atendida. Confira rua e bairro.
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    );
  })
);

AddressInput.displayName = 'AddressInput';
