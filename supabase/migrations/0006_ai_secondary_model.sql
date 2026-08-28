-- Optional secondary (fallback) model for the AI provider.
--
-- When the primary model's request fails (provider error, timeout, or output
-- that isn't usable JSON), the analysis engine retries the identical request
-- with this model instead. Null / empty = no fallback, behaviour unchanged.
--
-- Same base URL and API key as the primary: the fallback is a different model
-- on the same provider, not a second provider.

alter table public.admin_settings
  add column if not exists api_model_name_secondary text;
