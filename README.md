# Kronos — Gestão de Atividades

Aplicação web para organizar fluxos operacionais, distribuir casos entre uma equipe e acompanhar prazos, pendências e produtividade em um painel gerencial.

> **Projeto demonstrativo:** esta versão foi preparada para portfólio e utiliza somente pessoas, localidades e registros fictícios. Os fluxos representam problemas reais de engenharia de software, sem dados corporativos ou informações confidenciais.

## Principais recursos

- autenticação por sessão e perfis de administrador e técnico;
- atividades com etapas, metas e prazos configuráveis;
- distribuição, avanço, conclusão e tratamento de pendências em lote;
- indicadores operacionais e acompanhamento da equipe;
- importação automática de casos por planilhas XLSX;
- biblioteca de arquivos por atividade e exportação para análise;
- interface responsiva com temas claro e escuro.

## Stack

| Camada | Tecnologias |
| --- | --- |
| Backend | Python, Flask, SQLite |
| Frontend | React, Vite, Lucide React |
| Dados | openpyxl, importação XLSX |
| Segurança | Werkzeug password hashing, sessões HTTP-only |

## Executar com dados de demonstração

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

Acesse `http://localhost:5001/admin` com usuário `admin.demo` e senha `KronosDemo@2026`.

A carga inclui duas atividades, três técnicos e 48 casos fictícios em diferentes etapas. Para recriar somente uma base local descartável, execute `python seed_demo.py --reset`.

## Iniciar uma base vazia

Defina a senha inicial fora do código antes da primeira execução:

```powershell
$env:KRONOS_ADMIN_PASSWORD = "uma-senha-forte"
python app.py
```

O banco `kronos.db`, o segredo de sessão `.kronos_secret`, uploads e planilhas locais são ignorados pelo Git. Nunca publique esses arquivos.

## Estrutura resumida

```text
├── app.py             # API Flask, autenticação e persistência
├── seed_demo.py       # carga reproduzível de dados fictícios
├── src/               # interface React
├── static/            # identidade visual
└── requirements.txt   # dependências Python
```

## Aviso

Este projeto é uma demonstração de portfólio. Antes de um uso em produção, seriam necessários revisão de segurança, testes automatizados, migrações de banco e um servidor WSGI configurado.
