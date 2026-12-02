// Caminho: /frontend/src/components/obras/MembrosDialog.tsx
// Membros da obra (Docs/plano-membros-obra.md). O dono adiciona pelo e-mail de
// uma conta existente, troca o papel e remove; os demais só veem a lista e
// podem sair da obra. As regras valem no backend: aqui só se escolhe o que mostrar.

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, LogOut, Trash2, UserPlus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/auth/useAuth";
import { useObraAtiva } from "@/contexts/useObraAtiva";
import {
  useAdicionarMembro,
  useAlterarPapelMembro,
  useMembros,
  useRemoverMembro,
} from "@/hooks/useMembros";
import { mensagemDeErro } from "@/lib/erroApi";
import { NOME_PAPEL, type Obra } from "@/types/obra";
import { adicionarMembroSchema, type AdicionarMembroValues, type PapelMembro } from "@/types/membro";

const CAMPO =
  "h-9 rounded-md border border-slate-800 bg-slate-950 px-2 text-sm text-slate-100 focus-visible:outline-none focus-visible:border-indigo-500";

interface MembrosDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  obra: Obra | null;
}

export function MembrosDialog({ open, onOpenChange, obra }: Readonly<MembrosDialogProps>) {
  const obraId = obra?.id ?? "";
  const ehDono = (obra?.meuPapel ?? "DONO") === "DONO";
  const { usuario } = useAuth();
  const { obraAtivaId, limparObraAtiva } = useObraAtiva();
  const { data: membros, isLoading } = useMembros(open ? obraId : null);
  const adicionar = useAdicionarMembro(obraId);
  const alterarPapel = useAlterarPapelMembro(obraId);
  const remover = useRemoverMembro(obraId);
  const [erro, setErro] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AdicionarMembroValues>({
    resolver: zodResolver(adicionarMembroSchema),
    defaultValues: { email: "", papel: "GESTOR" },
  });

  function handleOpenChange(aberto: boolean) {
    if (!aberto) {
      setErro(null);
      reset();
    }
    onOpenChange(aberto);
  }

  const aoFalhar = (padrao: string) => (e: unknown) => setErro(mensagemDeErro(e, padrao));

  function onSubmit(values: AdicionarMembroValues) {
    setErro(null);
    adicionar.mutate(values, {
      onSuccess: () => reset({ email: "", papel: values.papel }),
      onError: aoFalhar("Não foi possível adicionar o membro."),
    });
  }

  function sair() {
    if (!usuario) return;
    remover.mutate(usuario.id, {
      onSuccess: () => {
        if (obraAtivaId === obraId) limparObraAtiva();
        handleOpenChange(false);
      },
      onError: aoFalhar("Não foi possível sair da obra."),
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Membros da obra</DialogTitle>
          <DialogDescription>
            {obra?.nome}. Gestor altera tudo; Proprietário só visualiza e exporta.
          </DialogDescription>
        </DialogHeader>

        {erro && (
          <p className="rounded-md border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-400">{erro}</p>
        )}

        {isLoading ? (
          <Loader2 className="mx-auto h-5 w-5 animate-spin text-slate-500" />
        ) : (
          <ul className="divide-y divide-slate-800 rounded-md border border-slate-800" aria-label="Membros">
            {membros?.map((m) => (
              <li key={m.usuarioId} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm text-slate-100">{m.nome}</p>
                  <p className="truncate text-xs text-slate-500">{m.email}</p>
                </div>
                {ehDono && m.papel !== "DONO" ? (
                  <div className="flex shrink-0 items-center gap-2">
                    <select
                      aria-label={`Papel de ${m.nome}`}
                      className={CAMPO}
                      value={m.papel}
                      onChange={(e) =>
                        alterarPapel.mutate(
                          { usuarioId: m.usuarioId, papel: e.target.value as PapelMembro },
                          { onError: aoFalhar("Não foi possível alterar o papel.") },
                        )
                      }
                    >
                      <option value="GESTOR">Gestor</option>
                      <option value="PROPRIETARIO">Proprietário</option>
                    </select>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Remover ${m.nome}`}
                      className="text-red-400 hover:text-red-300"
                      onClick={() =>
                        remover.mutate(m.usuarioId, { onError: aoFalhar("Não foi possível remover o membro.") })
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <span className="shrink-0 rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                    {NOME_PAPEL[m.papel]}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}

        {ehDono ? (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-2 border-t border-slate-800 pt-4">
            <Label htmlFor="membro-email">Adicionar pelo e-mail de uma conta cadastrada</Label>
            <div className="flex flex-wrap gap-2">
              <Input id="membro-email" type="email" placeholder="pessoa@exemplo.com" className="min-w-0 flex-1" {...register("email")} />
              <select aria-label="Papel do novo membro" className={CAMPO} {...register("papel")}>
                <option value="GESTOR">Gestor</option>
                <option value="PROPRIETARIO">Proprietário</option>
              </select>
              <Button type="submit" disabled={adicionar.isPending}>
                <UserPlus className="mr-1 h-4 w-4" /> Adicionar
              </Button>
            </div>
            {errors.email && <p className="text-xs text-red-400">{errors.email.message}</p>}
          </form>
        ) : (
          <div className="flex justify-end border-t border-slate-800 pt-4">
            <Button variant="outline" className="text-red-400 hover:text-red-300" onClick={sair} disabled={remover.isPending}>
              <LogOut className="mr-1 h-4 w-4" /> Sair da obra
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
