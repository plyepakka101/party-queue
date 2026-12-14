create table rooms (
  code text primary key,
  host_token uuid not null default gen_random_uuid(),
  max_per_user int not null default 3,  -- 0 = unlimited
  skip_votes int not null default 2,
  max_duration int not null default 0,  -- seconds, 0 = unlimited
  intermission int not null default 0,  -- seconds between songs, -1 = wait for manual start
  auto_dj boolean not null default false,
  require_approval boolean not null default false,
  room_pin text,                        -- optional 4-digit PIN (null = disabled)
  mystery_mode boolean not null default false,
  owner_profile text,
  library_mode text not null default 'shared' check (library_mode in ('shared','profile','room')),
  locked boolean not null default false,
  theme text not null default 'default',
  banned_users text[] not null default '{}',
  command text,                         -- last remote control command
  command_seq int not null default 0,
  sync_item bigint,                     -- playback position of the main screen
  sync_pos real,
  sync_playing boolean,
  sync_at timestamptz,
  created_at timestamptz not null default now()
);

create table queue_items (
  id bigint generated always as identity primary key,
  room_code text not null references rooms(code) on delete cascade,
  video_id text not null,
  title text not null,
  user_id text not null,
  nickname text not null,
  priority int not null default 0,
  upvotes text[] not null default '{}',
  status text not null default 'queued' check (status in ('pending','queued','playing','done')),
  created_at timestamptz not null default now()
);
create index on queue_items (room_code, status);

create table skip_votes (
  item_id bigint not null references queue_items(id) on delete cascade,
  user_id text not null,
  primary key (item_id, user_id)
);

create table room_events (
  id bigint generated always as identity primary key,
  room_code text not null references rooms(code) on delete cascade,
  kind text not null check (kind in ('reaction','message','sfx')),
  content text not null,
  nickname text not null,
  created_at timestamptz not null default now()
);
create index on room_events (room_code, id desc);

create table songs (
  video_id text primary key,
  title text not null,
  duration int,
  play_count int not null default 1,
  good_votes int not null default 0,
  bad_votes int not null default 0,
  last_played_at timestamptz not null default now()
);
create index on songs (play_count desc, last_played_at desc);

create table user_songs (
  profile_id text not null,
  video_id text not null,
  title text not null,
  duration int,
  is_favorite boolean not null default false,
  playlists text[] not null default '{}',
  play_count int not null default 1,
  updated_at timestamptz not null default now(),
  primary key (profile_id, video_id)
);
create index on user_songs (profile_id, updated_at desc);

-- RLS on with no policies: only the server (service role key) can access
alter table rooms enable row level security;
alter table queue_items enable row level security;
alter table skip_votes enable row level security;
alter table room_events enable row level security;
alter table songs enable row level security;
alter table user_songs enable row level security;

-- the server (service role) needs table privileges; anon and authenticated get none
grant select, insert, update, delete on rooms, queue_items, skip_votes, room_events, songs, user_songs to service_role;
