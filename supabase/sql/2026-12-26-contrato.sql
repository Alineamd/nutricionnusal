-- Contrato de encargo de tratamiento (Gestión > Contrato). Solo añade una tabla; no toca las existentes.
create table if not exists nusal."Contrato" (
  "id" text not null,
  "numero" integer not null,
  "estado" text not null default 'borrador',
  "datos" jsonb not null,
  "texto" jsonb,
  "huella" text,
  "firmaAgencia" jsonb,
  "firmaConsulta" jsonb,
  "firmadoEl" timestamp(3) without time zone,
  "createdAt" timestamp(3) without time zone not null default current_timestamp,
  "updatedAt" timestamp(3) without time zone not null,
  constraint "Contrato_pkey" primary key ("id")
);
create unique index if not exists "Contrato_numero_key" on nusal."Contrato" ("numero");
alter table nusal."Contrato" enable row level security;
revoke all on table nusal."Contrato" from anon, authenticated;
