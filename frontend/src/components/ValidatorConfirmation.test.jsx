import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ValidatorConfirmation } from "./ValidatorConfirmation";

const reporter = "0x0000000000000000000000000000000000000001";
const validator = "0x0000000000000000000000000000000000000002";

describe("actions de validation selon le rôle", () => {
  it("désactive la confirmation pour un visiteur et explique pourquoi", () => {
    render(
      <ValidatorConfirmation
        account=""
        isValidator={false}
        reporter={reporter}
        status={1}
      />
    );

    expect(screen.getByRole("button", { name: "Confirmer le signalement" })).toBeDisabled();
    expect(screen.getByText("Connectez MetaMask pour confirmer un signalement.")).toBeInTheDocument();
  });

  it("désactive l’auto-confirmation du rapporteur", () => {
    render(
      <ValidatorConfirmation
        account={reporter}
        isValidator
        reporter={reporter}
        status={1}
      />
    );

    expect(screen.getByRole("button", { name: "Confirmer le signalement" })).toBeDisabled();
    expect(screen.getByText("Le rapporteur ne peut pas confirmer son propre signalement.")).toBeInTheDocument();
  });

  it("explique l’auto-confirmation même si le rapporteur n’est pas validateur", () => {
    render(
      <ValidatorConfirmation
        account={reporter}
        isValidator={false}
        reporter={reporter}
        status={1}
      />
    );

    expect(screen.getByText("Le rapporteur ne peut pas confirmer son propre signalement.")).toBeInTheDocument();
  });

  it("autorise un validateur et transmet le clic", () => {
    const onConfirm = vi.fn();
    render(
      <ValidatorConfirmation
        account={validator}
        isValidator
        reporter={reporter}
        status={2}
        onConfirm={onConfirm}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Confirmer le signalement" }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("désactive une confirmation déjà enregistrée", () => {
    render(
      <ValidatorConfirmation
        account={validator}
        isValidator
        reporter={reporter}
        alreadyConfirmed
        status={2}
      />
    );

    expect(screen.getByRole("button", { name: "Confirmer le signalement" })).toBeDisabled();
    expect(screen.getByText("Ce compte a déjà confirmé ce signalement.")).toBeInTheDocument();
  });
});
