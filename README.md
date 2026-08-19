# Kronos — Gestão de Atividades

Sistema web para cadastrar operações, importar demandas, distribuir casos entre técnicos e acompanhar prazo, etapa, pendências e produtividade em um único painel.

> **Sobre esta versão:** projeto demonstrativo preparado para portfólio. Pessoas, localidades e registros são fictícios; integrações e dados corporativos não fazem parte do repositório.

## O problema que a ferramenta resolve

Operações conduzidas por planilhas costumam perder o histórico de quem assumiu cada caso, em qual etapa ele está e por que ficou pendente. O Kronos transforma esse processo em um fluxo rastreável: cada atividade define etapas e metas, cada caso possui responsável e prazo, e cada mudança fica disponível para consulta gerencial.

## Como funciona

1. O administrador cria uma atividade, define suas etapas, prazo e meta.
2. Os casos são cadastrados ou importados de uma planilha XLSX.
3. Técnicos filtram a fila e assumem um ou vários casos.
4. Durante a execução, o responsável avança etapas, registra anotações ou abre uma pendência.
5. A pendência pode ser tratada e o caso retorna ao fluxo até a conclusão.
6. O dashboard consolida volume, prazo e desempenho por atividade e por integrante.

## Funcionalidades em detalhes

| Módulo | O que faz |
| --- | --- |
| Atividades | CRUD de operações, configuração de etapas, prazo, meta, status e códigos públicos. |
| Casos | Consulta com filtros, atribuição individual ou em lote, avanço de etapa, conclusão e alteração de prazo. |
| Pendências | Registra o motivo que interrompeu o fluxo e permite resolver e devolver o item à operação. |
| Correções em lote | Aplica uma mesma correção a um conjunto selecionado de casos, preservando o contexto da ação. |
| Importação | Lê arquivos XLSX, transforma as linhas em casos e registra o histórico da pasta/importação. |
| Arquivos | Upload, listagem, download individual e geração de ZIP por atividade. |
| Planilhas auxiliares | Lista, pré-visualiza e disponibiliza arquivos de apoio para a equipe. |
| Indicadores | Exibe totais, distribuição por etapa, evolução, metas e desempenho por atividade. |
| Acesso público | Oferece visão somente leitura por código para consultas que não exigem conta operacional. |
| Usuários | Criação, edição, ativação e desativação de contas com perfis distintos. |

## Perfis e permissões

| Perfil | Acesso principal |
| --- | --- |
| Administrador | Configuração de atividades, usuários, arquivos, importações e visão completa dos indicadores. |
| Técnico | Tratamento dos casos, anotações, pendências e consulta dos próprios resultados. |
| Visualizador | Acompanhamento sem permissão para alterar o fluxo operacional. |
| Público | Consulta limitada às atividades disponibilizadas por código. |

## Entradas e saídas

- **Entradas:** atividades configuradas na interface, casos digitados ou importados por XLSX e arquivos auxiliares enviados pela equipe.
- **Processamento:** validação, persistência em SQLite, cálculo de prazos e agregação dos indicadores.
- **Saídas:** dashboards, filas filtradas, prévias de planilhas, downloads de arquivos e pacotes ZIP.

## Arquitetura

```mermaid
flowchart LR
    UI[React + Vite] --> API[API Flask]
    API --> DB[(SQLite)]
    API --> XLSX[Importação XLSX]
    API --> FILES[Arquivos e uploads]
```

| Camada | Tecnologias |
| --- | --- |
| Backend | Python, Flask, SQLite |
| Frontend | React, Vite, Lucide React |
| Dados | openpyxl e importação XLSX |
| Segurança | Hash de senha com Werkzeug e sessão HTTP-only |

## Executar com dados fictícios

Requisitos: Python 3.11+ e Node.js 18+.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
npm install
npm run build
python seed_demo.py
python app.py
```

Acesse `http://localhost:5001/admin` com `admin.demo` / `KronosDemo@2026`. A carga cria duas atividades, três técnicos e 48 casos. Para recriá-la, use `python seed_demo.py --reset`.

Para iniciar uma base vazia, defina `$env:KRONOS_ADMIN_PASSWORD` antes de executar `python app.py`.

## Estrutura principal

```text
app.py            API, autenticação, regras e persistência
seed_demo.py      gerador reproduzível de dados fictícios
src/              aplicação React
static/           arquivos estáticos e identidade visual
requirements.txt  dependências Python
```

## Segurança e limites

O banco `kronos.db`, o segredo `.kronos_secret`, uploads e planilhas locais são ignorados pelo Git. Para produção ainda são necessários migrações versionadas, testes automatizados, proteção CSRF, banco gerenciado, armazenamento externo e servidor WSGI.
