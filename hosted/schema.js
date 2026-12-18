import { gzipSync } from "node:zlib";
export async function capture(tx, generation, seq, stamp, bytes) {
  const data = gzipSync(bytes, { level: 3 }).toString("base64");
  await tx`insert into cellwork.wall values(${generation},${seq},${stamp},${data})`;
}
export async function init(sql, sha) {
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(923415,4)`;
    await tx`create schema if not exists cellwork`;
    await tx`revoke all on schema cellwork from public`;
    await tx`create table if not exists cellwork.site_ca (
      singleton boolean primary key default true check (singleton),
      ca text check (ca ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
      revision integer not null default 0 check (revision >= 0))`;
    await tx`insert into cellwork.site_ca(singleton) values(true) on conflict do nothing`;
    await tx`create table if not exists cellwork.runs (
   id integer primary key, sha text not null, started bigint not null,
   last_cut bigint not null default 0, checkpoint text, stamp text, previous text,
   summary jsonb, stop bigint)`;
    await tx`create table if not exists cellwork.events (
   generation integer references cellwork.runs(id), seq integer, uid uuid unique,
   payload text not null, primary key(generation,seq))`;
    await tx`create table if not exists cellwork.wall (
      generation integer, seq integer, stamp text not null, data text not null,
      primary key(generation,seq), foreign key(generation,seq) references cellwork.events(generation,seq))`;
    await tx`create table if not exists cellwork.limits (client text primary key, until_ms bigint not null)`;
    await tx`create table if not exists cellwork.sponsored (
      request text primary key, sig text unique not null, amount integer not null, actor text not null,
      client text not null, created bigint not null, generation integer not null, seq integer not null)`;
    await tx`create table if not exists cellwork.workers (
      generation integer primary key, seen bigint not null)`;
    await tx`alter table cellwork.sponsored alter column sig drop not null`;
    await tx`create table if not exists cellwork.relay (
      request text primary key references cellwork.sponsored(request), job jsonb not null, created bigint not null)`;
    await tx`alter table cellwork.relay add column if not exists fetched bigint`;
    await tx`create index if not exists sponsor_window on cellwork.sponsored(created)`;
    await tx`insert into cellwork.runs(id,sha,started) values(1,${sha},floor(extract(epoch from clock_timestamp())*1000)) on conflict do nothing`;
  });
}
