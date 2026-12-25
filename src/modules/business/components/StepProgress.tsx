import "./StepProgress.css";

interface StepProgressProps {
  currentStep: number;
  labels: readonly string[];
}

/** Uma barra por etapa e o nome da etapa atual por extenso. */
export function StepProgress({ currentStep, labels }: StepProgressProps) {
  const totalSteps = labels.length;
  const current = labels.at(currentStep - 1) ?? `Etapa ${currentStep}`;

  return (
    <div className="step-progress" role="group" aria-label={`Etapa ${currentStep} de ${totalSteps}`}>
      <ol aria-hidden="true">
        {labels.map((label, index) => (
          <li
            key={label}
            data-state={index + 1 < currentStep ? "done" : index + 1 === currentStep ? "current" : "next"}
          />
        ))}
      </ol>
      <p>
        <strong>{current}</strong>
        <span>{currentStep} de {totalSteps}</span>
      </p>
    </div>
  );
}
