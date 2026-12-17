# 0054 — Segredos versionados com SOPS (staging, prod e GitHub Actions)

Status: code-complete (commits locais, nada enviado). Validação pendente: valores reais dos segredos, bootstrap do operador no cluster e chaves SOPS_AGE_KEY_* no GitHub (ver "Ações do usuário"); não validado: actionlint e sync real no Argo CD.

## Objetivo

Guardar os segredos de runtime de staging e produção **criptografados no repositório** com
[SOPS](https://github.com/getsops/sops) + [age](https://github.com/FiloSottile/age), e consumi-los em:

1. **Kubernetes/Argo CD** (`zaimu-staging`, `zaimu-prod`): hoje o Secret `zaimu-env` é criado à mão e "nunca é commitado".
2. **Compose de produção** (`compose.production.yaml`, `env_file: .env`).
3. **GitHub Actions**: workflows que hoje dependem de secrets cadastrados à mão (S3, Grafana, Tauri, Android, iOS, Polp…).

Fora de escopo: segredos de desenvolvimento local (`backend/.env`, continua gitignored), o bootstrap do OpenTofu
(`infra/cloud/bootstrap`, cria as credenciais R2/AWS e precisa existir antes de qualquer decrypt).

## Decisões

| Tema     | Decisão                                                                                                                     | Motivo                                                                                                                                             |
| -------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cifra    | age (não KMS/PGP)                                                                                                           | Sem dependência de cloud, chave pequena, funciona offline, igual em cluster, compose e CI.                                                         |
| Chaves   | **uma por ambiente** (`staging`, `prod`) + a chave pessoal do desenvolvedor como recipient                                  | Revogar/rotacionar um ambiente sem tocar no outro.                                                                                                 |
| Arquivos | `*.enc.yaml` / `*.enc.env`, versionados; plaintext nunca (`*.dec.*` no `.gitignore`)                                        | Convenção que o hook consegue verificar.                                                                                                           |
| Argo CD  | **sops-secrets-operator** (CRD `SopsSecret`, Helm chart fixado)                                                             | Decidido pelo usuário. Decifra no cluster, independe do Argo CD; o `SopsSecret` é um recurso comum do overlay.                                     |
| Compose  | `sops exec-env` / `sops -d` na máquina de deploy                                                                            | Substitui o `.env` manual sem mudar o compose.                                                                                                     |
| GitHub   | Dois secrets de repositório, `SOPS_AGE_KEY_BETA` e `SOPS_AGE_KEY_STABLE`; o resto vem de `.github/secrets/<canal>.enc.yaml` | Environments exigiriam aprovação em cada job do `apps.yml` (matriz de 5 plataformas); os Environments do Google Play continuam aprovando o upload. |

## Estrutura de arquivos

```
.sops.yaml                                   # creation_rules por caminho -> recipients age
infra/kubernetes/overlays/staging/secret.enc.yaml   # SopsSecret zaimu-env (encrypted_suffix Templates)
infra/kubernetes/overlays/prod/secret.enc.yaml
infra/compose/production.enc.env                    # dotenv cifrado para o compose
.github/secrets/beta.enc.yaml                       # segredos usados pelos workflows beta/CI
.github/secrets/stable.enc.yaml                     # idem stable (chave de prod)
docs/development/secrets.md                         # fluxo, rotação, recuperação
```

## Passos

### 1. Fundação (local, sem efeito remoto)

- Instalar `sops` e `age` (não estão na máquina). Registrar/atualizar a entrada em `~/.agents/solutions/` (`sops`, `age`) e rodar `check-public` + `index`.
- Gerar chaves age: `staging`, `prod` e uma pessoal. As privadas ficam **fora do repositório** (gerenciador de senhas + backup offline); só as públicas entram no `.sops.yaml`.
- Criar `.sops.yaml` com `creation_rules` por `path_regex`; `.gitignore` para `*.dec.*`; `.gitattributes` com diff textconv opcional para `*.enc.*`.
- Escrever `docs/development/secrets.md` (editar com `sops <arquivo>`, adicionar recipient com `sops updatekeys`, rotação, perda de chave).

### 2. Guard-rails de repositório

- Estender `scripts/validate-staged.ts` (hook pre-commit) para falhar se um arquivo `*.enc.*` staged não tiver o bloco `sops:` com MAC, ou se aparecer qualquer `*.dec.*`/`.env` staged. Sem script novo de validação: só uma verificação no validador existente.
- Regra nos `AGENTS.md` (template + global): agentes nunca descriptografam, imprimem ou commitam segredos; edição de `*.enc.*` só via `sops`. Estender `scripts/agent-hooks/block-generated-edits.ts`? **Não**: criar a regra de bloqueio de leitura de `*.dec.*` no mesmo script compartilhado e ligá-lo em `.claude/settings.json` e `.codex/hooks.json`.

### 3. Kubernetes / Argo CD (sops-secrets-operator)

- `infra/kubernetes/argocd/sops-operator.yaml` instala o chart `isindir/sops-secrets-operator` (versão fixada) no namespace `sops-operator`, com a chave age montada de um Secret `sops-age-keys` criado à mão (staging + prod, mesmo cluster).
- `overlays/<env>/secret.enc.yaml` é um `SopsSecret` (só `spec.secretTemplates` cifrado) listado em `resources:` do overlay; gera o Secret `zaimu-env`, que os Deployments e o Job de migração já consomem.
- `argocd/project.yaml` libera o repositório do chart, o namespace do operador e CRD/ClusterRole/ClusterRoleBinding.
- Limitação honesta: o operador decifra staging e prod; o isolamento é no Git/CI. O Job `PreSync` roda antes do `SopsSecret` existir no primeiro sync: bootstrap documentado em `docs/development/secrets.md`.

### 4. Compose de produção

- `infra/compose/production.enc.env` cifrado; deploy passa a ser
  `sops exec-env infra/compose/production.enc.env 'docker compose -f compose.production.yaml up -d'`
  (ou `sops -d --output .env` com `umask 077`). Atualizar a seção "Migrations on deploy" do `cd.md`.

### 5. GitHub Actions

- Action composta `.github/actions/sops-env` + `.github/scripts/sops-env.py` (padrão do `setup-bun`): instala `sops` por versão e checksum fixos, lê `SOPS_AGE_KEY` (do Environment), descriptografa o arquivo do canal, aplica `::add-mask::` em cada valor e exporta para `$GITHUB_ENV`/outputs. Actions de terceiros por SHA.
- Migrar por prioridade (maior ganho primeiro): `apps.yml` (S3, Tauri updater, Android, iOS, Play), `grafana-dashboards.yml`, `infra.yml` (`POLP_WEBHOOK_SECRET`; R2/AWS do bootstrap **ficam** como GitHub secrets/OIDC, pois são pré-requisito).
- Binários (keystore Android, `.p12`, `.mobileprovision`): continuam em base64, agora como valor do yaml cifrado (mesmo formato dos secrets antigos).
- Mapeamento: `beta.yml` (imagens), `grafana-dashboards.yml`, `infra.yml` beta → `beta`; `apps.yml` → `inputs.channel`; `infra.yml` stable → `stable` (o Environment `infra-stable` continua aprovando).
- PRs de fork não recebem secrets: CI de PR continua sem SOPS (testes usam serviços descartáveis). Nada de decrypt em `pull_request`.
- Validar com `actionlint .github/workflows/*.yml`; `GITHUB_TOKEN` e `vars.*` não-sensíveis continuam como estão.

### 6. Propagação do template

- A parte genérica (`.sops.yaml`, action `sops-env`, verificação no `validate-staged.ts`, regra dos `AGENTS.md`, `docs/development/secrets.md`) é código/regras de template: aplicar em `~/Projects/ts-monorepo` e propagar para cada projeto de `~/Projects/template-sync.txt` (worktree por repo, commit local, sem push), adaptando stack. Os arquivos `*.enc.*` e overlays do Zaimu **não** vão para o template.
- Alinhar `~/.agents/AGENTS.md` com as regras de agentes.

## Commits previstos (atômicos)

1. `chore(infra): add sops and age configuration` (.sops.yaml, gitignore, docs)
2. `chore(scripts): reject plaintext secrets in staged validation`
3. `feat(infra): decrypt staging secrets with sops-secrets-operator`
4. `feat(infra): decrypt prod secrets with sops-secrets-operator`
5. `feat(infra): deploy compose production from a sops env file`
6. `feat(ci): add sops-env action and use it in workflows` (um commit por workflow migrado)
7. `docs: document sops secrets workflow`

## Ações do usuário (cruzam a fronteira local — eu paro e peço)

- Fornecer/exportar os valores atuais do `zaimu-env` (não leio o cluster nem rodo `kubectl`).
- Aplicar o patch do `argocd-repo-server` e criar o Secret `sops-age` no cluster.
- Cadastrar `SOPS_AGE_KEY_BETA` (conteúdo de `~/.config/sops/age/staging.txt`) e `SOPS_AGE_KEY_STABLE` (`prod.txt`) como secrets do repositório; preencher os valores com `sops` nos arquivos cifrados (hoje placeholders vazios) **antes** do próximo run; só então remover os secrets antigos migrados.\n- Backup offline das três chaves privadas em `~/.config/sops/age/`.
- Rotacionar os segredos que já circularam em texto puro, se houver dúvida de exposição.

## Riscos

- **Perda da chave privada = perda dos segredos**: backup offline obrigatório antes do primeiro commit cifrado.
- Segredos cifrados ficam no histórico para sempre: rotação de recipient exige `updatekeys` **e** rotação dos valores se um recipient for comprometido.
- O operador precisa da chave privada de staging e prod no cluster; fixar a versão do chart ao atualizar.
- Mascarar valores no log do Actions é best-effort: nunca imprimir o arquivo decifrado nem usar `set -x`.

## Perguntas em aberto

Resolvidas: SOPS = Mozilla SOPS; operador in-cluster (sops-secrets-operator) em vez de KSOPS; secrets do GitHub migrados também.
