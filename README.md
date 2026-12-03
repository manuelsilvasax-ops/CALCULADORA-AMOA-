# Gestão pessoal administrativa AMOA

Calculadora de horas letivas e não letivas (CCT CNEF/FENPROF) da AMOA, com banco de horas anual, calendário escolar, férias, tempo de serviço e registo de atividades.

- `index.html` — calculadora da direção (entrada com conta Supabase).
- `registo.html` — página pública para os professores enviarem atividades (`/registo`).
- Dados: Supabase (tabelas `estado`, `professores`, `atividades_pendentes`, `admin_emails`).
- Alojamento: Vercel (site estático).
