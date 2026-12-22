-- Agendador da rotina /api/cron/cobrancas, a cada 5 minutos, pelo próprio banco (só produção).
-- O cron da Vercel, no plano gratuito, roda uma vez por dia — pouco para ofertas de 60 minutos.
-- O token nasce aqui e fica no cofre do Supabase; o site só conhece o SHA-256 dele.
-- Para trocar o token, apague o segredo 'cron_token' do cofre e rode este arquivo de novo.
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
declare
  token text;
begin
  select decrypted_secret into token from vault.decrypted_secrets where name = 'cron_token';
  if token is null then
    token := encode(extensions.gen_random_bytes(32), 'hex');
    perform vault.create_secret(token, 'cron_token', 'Autentica o agendador em /api/cron/cobrancas');
  end if;
  insert into public.settings (chave, valor, descricao, "atualizadoEm")
  values ('CRON_TOKEN_SHA256', encode(sha256(convert_to(token, 'utf8')), 'hex'),
          'Controle interno do cron. Não editar.', now())
  on conflict (chave) do update set valor = excluded.valor, "atualizadoEm" = now();
end $$;

select cron.schedule('prime-rotina', '*/5 * * * *', $$
  select net.http_get(
    url := 'https://primediarias.com.br/api/cron/cobrancas',
    headers := jsonb_build_object('Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_token')),
    timeout_milliseconds := 60000
  );
$$);

-- O histórico do agendador cresce sem limite se ninguém limpar.
select cron.schedule('prime-limpa-historico', '0 6 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
