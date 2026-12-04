# Meu Sistema

Sistema pessoal de organização (PWA) para trabalhos de social media e para a faculdade.

## Funcionalidades
- **Início:** tarefas do dia, pontuação, nível e sequência de dias.
- **Trabalhos:** calendário de posts por marca (Ideia → Prompt → Arte → Postado) e mural de referências importadas do Pinterest.
- **Faculdade:** semestres, matérias e bimestres, com arquivos armazenados na nuvem.
- **Provas:** página pública, somente leitura, com as provas marcadas como compartilhadas.

## Tecnologias
HTML, CSS e JavaScript (sem framework) · Supabase (PostgreSQL, Auth, Storage, Edge Functions) · GitHub Pages · PWA instalável no celular.

## Estrutura
- `index.html`, `style.css`, `app.js`: aplicação
- `supabase/schema.sql`: tabelas e regras de segurança (RLS)
- `supabase/functions/pin-import`: importação de imagens do Pinterest
