# Exportação para o Power BI

Execute `gerar_power_bi.bat`. Os arquivos abaixo serão criados na pasta `power_bi`:

- `produtividade.xlsx`: produtividade diária por colaborador e atividade;
- `acompanhamento_atividades.xlsx`: situação consolidada de cada atividade/projeto;
- `casos_detalhados.xlsx`: possui a aba `Todos os casos` e uma aba separada para cada atividade, sempre com uma linha por caso;
- `geracao.log`: histórico das execuções e eventuais erros.

Os arquivos são substituídos a cada execução e mantêm sempre o mesmo nome, permitindo que o Power BI atualize a fonte sem alterar a configuração.

## Agendador de Tarefas do Windows

Crie uma tarefa e, em **Ações > Iniciar um programa**, selecione `gerar_power_bi.bat`. Em **Iniciar em**, informe a pasta deste sistema. Configure a periodicidade diária e marque a opção para executar mesmo que o usuário não esteja conectado, caso isso seja necessário no ambiente.

No Power BI, use **Obter dados > Pasta de trabalho do Excel** e selecione cada arquivo. Datas armazenadas pelo Kronos em UTC são exportadas no horário de São Paulo.
