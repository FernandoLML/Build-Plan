// Caminho: /frontend/src/components/obras/MembrosDialog.test.tsx
// Diálogo de membros: o dono vê o formulário e os controles; um membro só vê a
// lista e o botão de sair. A API é simulada (camada api/).

import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, type AxiosResponse } from "axios";

import { renderComProviders } from "@/test/utils";
import { MembrosDialog } from "./MembrosDialog";
import { permissaoDoPapel } from "@/hooks/usePermissaoObra";
import type { Obra } from "@/types/obra";

vi.mock("@/api/membros", () => ({
  membrosApi: { listar: vi.fn(), adicionar: vi.fn(), alterarPapel: vi.fn(), remover: vi.fn() },
}));
vi.mock("@/auth/useAuth", () => ({ useAuth: () => ({ usuario: { id: "u-membro" } }) }));
const limparObraAtiva = vi.fn();
vi.mock("@/contexts/useObraAtiva", () => ({
  useObraAtiva: () => ({ obraAtivaId: "obra-1", limparObraAtiva }),
}));
import { membrosApi } from "@/api/membros";

const obra: Obra = {
  id: "obra-1",
  nome: "Residencial Aurora",
  descricao: null,
  endereco: null,
  usuarioId: "u-dono",
  createdAt: "2026-01-01T12:00:00.000Z",
  updatedAt: "2026-01-01T12:00:00.000Z",
};

const MEMBROS = [
  { usuarioId: "u-dono", nome: "Ana Dona", email: "ana@exemplo.com", papel: "DONO" as const },
  { usuarioId: "u-membro", nome: "Bruno Gestor", email: "bruno@exemplo.com", papel: "GESTOR" as const },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(membrosApi.listar).mockResolvedValue(MEMBROS);
});

describe("MembrosDialog", () => {
  it("para o dono: lista, adiciona pelo e-mail e troca o papel", async () => {
    vi.mocked(membrosApi.adicionar).mockResolvedValue({
      usuarioId: "u3",
      nome: "Carla",
      email: "carla@exemplo.com",
      papel: "PROPRIETARIO",
    });
    vi.mocked(membrosApi.alterarPapel).mockResolvedValue();
    renderComProviders(<MembrosDialog open onOpenChange={vi.fn()} obra={{ ...obra, meuPapel: "DONO" }} />);

    expect(await screen.findByText("Bruno Gestor")).toBeInTheDocument();
    expect(screen.getByText("Dono")).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText(/Adicionar pelo e-mail/), "carla@exemplo.com");
    await userEvent.selectOptions(screen.getByLabelText("Papel do novo membro"), "PROPRIETARIO");
    await userEvent.click(screen.getByRole("button", { name: /Adicionar/ }));
    await waitFor(() =>
      expect(membrosApi.adicionar).toHaveBeenCalledWith("obra-1", "carla@exemplo.com", "PROPRIETARIO"),
    );

    await userEvent.selectOptions(screen.getByLabelText("Papel de Bruno Gestor"), "PROPRIETARIO");
    await waitFor(() => expect(membrosApi.alterarPapel).toHaveBeenCalledWith("obra-1", "u-membro", "PROPRIETARIO"));
  });

  it("mostra a mensagem da API quando o e-mail não tem conta", async () => {
    const resposta = { status: 404, data: { message: "Nenhum usuário cadastrado com este e-mail." } } as AxiosResponse;
    vi.mocked(membrosApi.adicionar).mockRejectedValue(new AxiosError("404", "ERR", undefined, undefined, resposta));
    renderComProviders(<MembrosDialog open onOpenChange={vi.fn()} obra={obra} />);

    await userEvent.type(await screen.findByLabelText(/Adicionar pelo e-mail/), "x@exemplo.com");
    await userEvent.click(screen.getByRole("button", { name: /Adicionar/ }));
    expect(await screen.findByText("Nenhum usuário cadastrado com este e-mail.")).toBeInTheDocument();
  });

  it("para um membro: só a lista e o botão de sair da obra", async () => {
    vi.mocked(membrosApi.remover).mockResolvedValue();
    const onOpenChange = vi.fn();
    renderComProviders(<MembrosDialog open onOpenChange={onOpenChange} obra={{ ...obra, meuPapel: "GESTOR" }} />);

    expect(await screen.findByText("Bruno Gestor")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Adicionar pelo e-mail/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remover/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Sair da obra/ }));
    await waitFor(() => expect(membrosApi.remover).toHaveBeenCalledWith("obra-1", "u-membro"));
    expect(limparObraAtiva).toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("permissaoDoPapel", () => {
  it("proprietário só lê; gestor edita; só o dono é dono", () => {
    expect(permissaoDoPapel("PROPRIETARIO")).toMatchObject({ podeEditar: false, ehDono: false });
    expect(permissaoDoPapel("GESTOR")).toMatchObject({ podeEditar: true, ehDono: false });
    expect(permissaoDoPapel("DONO")).toMatchObject({ podeEditar: true, ehDono: true });
  });
});
