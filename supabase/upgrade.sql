-- only for a database created with the earlier schema.sql
alter table rooms add column if not exists max_per_user int not null default 3;
alter table rooms add column if not exists skip_votes int not null default 2;
alter table rooms add column if not exists max_duration int not null default 0;
alter table rooms add column if not exists intermission int not null default 0;
alter table rooms add column if not exists auto_dj boolean not null default false;
alter table rooms add column if not exists require_approval boolean not null default false;
alter table rooms add column if not exists room_pin text;
alter table rooms add column if not exists mystery_mode boolean not null default false;
alter table rooms add column if not exists owner_profile text;
alter table rooms add column if not exists library_mode text not null default 'shared' check (library_mode in ('shared','profile','room'));
alter table rooms add column if not exists locked boolean not null default false;
alter table rooms add column if not exists theme text not null default 'default';
alter table rooms add column if not exists banned_users text[] not null default '{}';
alter table queue_items add column if not exists priority int not null default 0;
alter table queue_items add column if not exists upvotes text[] not null default '{}';
alter table queue_items drop constraint if exists queue_items_status_check;
alter table queue_items add constraint queue_items_status_check check (status in ('pending','queued','playing','done'));
alter table rooms add column if not exists command text;
alter table rooms add column if not exists command_seq int not null default 0;
alter table rooms add column if not exists sync_item bigint;
alter table rooms add column if not exists sync_pos real;
alter table rooms add column if not exists sync_playing boolean;
alter table rooms add column if not exists sync_at timestamptz;
create table if not exists skip_votes (
  item_id bigint not null references queue_items(id) on delete cascade,
  user_id text not null,
  primary key (item_id, user_id)
);
alter table skip_votes enable row level security;

create table if not exists room_events (
  id bigint generated always as identity primary key,
  room_code text not null references rooms(code) on delete cascade,
  kind text not null check (kind in ('reaction','message')),
  content text not null,
  nickname text not null,
  created_at timestamptz not null default now()
);
create index if not exists room_events_room_code_id_idx on room_events (room_code, id desc);
alter table room_events drop constraint if exists room_events_kind_check;
alter table room_events add constraint room_events_kind_check check (kind in ('reaction','message','sfx'));
alter table room_events enable row level security;

create table if not exists songs (
  video_id text primary key,
  title text not null,
  duration int,
  play_count int not null default 1,
  last_played_at timestamptz not null default now()
);
create index if not exists songs_play_count_idx on songs (play_count desc, last_played_at desc);
alter table songs add column if not exists good_votes int not null default 0;
alter table songs add column if not exists bad_votes int not null default 0;
alter table songs enable row level security;

create table if not exists user_songs (
  profile_id text not null,
  video_id text not null,
  title text not null,
  duration int,
  is_favorite boolean not null default false,
  play_count int not null default 1,
  updated_at timestamptz not null default now(),
  primary key (profile_id, video_id)
);
create index if not exists user_songs_profile_idx on user_songs (profile_id, updated_at desc);
alter table user_songs add column if not exists playlists text[] not null default '{}';
alter table user_songs enable row level security;

-- the server (service role) needs table privileges; anon and authenticated get none
grant select, insert, update, delete on rooms, queue_items, skip_votes, room_events, songs, user_songs to service_role;
