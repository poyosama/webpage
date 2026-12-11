-- ==================== PANEL DEL ADMIN: PROYECTOS Y NÚMEROS DE CADA USUARIO (11/12/2026) ====================
-- ESTADO: pendiente de aplicar.
-- Solo el admin (@poyo). No cambia datos ni tablas: son dos funciones de lectura.

-- Números por usuario: cuánto subió y cuánto lo escuchan
create or replace function public.admin_users_stats()
returns table (
  user_id uuid, projects int, public_projects int, tracks int, tracks_with_audio int, tracks_lossless int,
  plays_received int, listeners int, plays_made int, likes_received int, followers int,
  last_upload timestamptz, first_upload timestamptz
)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if auth.uid() is distinct from '927df5ff-0c13-4088-abc7-52dbf9dbd41b'::uuid then
    raise exception 'solo admin';
  end if;
  return query
    select u.id,
           coalesce(pj.n, 0)::int, coalesce(pj.pub, 0)::int,
           coalesce(tk.n, 0)::int, coalesce(tk.audio, 0)::int, coalesce(tk.hq, 0)::int,
           coalesce(pl.n, 0)::int, coalesce(pl.people, 0)::int,
           coalesce(pm.n, 0)::int, coalesce(lk.n, 0)::int, coalesce(fo.n, 0)::int,
           tk.last_up, tk.first_up
    from auth.users u
    left join lateral (
      select count(*) n, count(*) filter (where p.visibility = 'public') pub
      from public.projects p where p.user_id = u.id
    ) pj on true
    left join lateral (
      select count(*) n,
             count(*) filter (where coalesce(t.audio_url, '') <> '') audio,
             count(*) filter (where coalesce(t.original_audio_url, '') <> '') hq,
             max(t.created_at) last_up, min(t.created_at) first_up
      from public.tracks t join public.projects p on p.id = t.project_id where p.user_id = u.id
    ) tk on true
    left join lateral (
      select count(*) n, count(distinct tp.user_id) people
      from public.track_plays tp join public.tracks t on t.id = tp.track_id
      join public.projects p on p.id = t.project_id where p.user_id = u.id
    ) pl on true
    left join lateral (select count(*) n from public.track_plays tp where tp.user_id = u.id) pm on true
    left join lateral (
      select count(*) n from public.track_likes l join public.tracks t on t.id::text = l.track_id
      join public.projects p on p.id = t.project_id where p.user_id = u.id
    ) lk on true
    left join lateral (select count(*) n from public.follows f where f.followee_id = u.id) fo on true;
end $$;
revoke all on function public.admin_users_stats() from public, anon;
grant execute on function public.admin_users_stats() to authenticated;

-- Todo lo que subió una persona (proyectos con sus tracks y el link para escucharlos), incluidos los privados
create or replace function public.admin_user_library(p_user uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is distinct from '927df5ff-0c13-4088-abc7-52dbf9dbd41b'::uuid then
    raise exception 'solo admin';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'title', p.title, 'artist', p.artist, 'type', p.type, 'visibility', p.visibility,
      'cover_url', case when p.cover_url like 'http%' or p.cover_url like '/%' then p.cover_url end,
      'created_at', p.created_at, 'updated_at', p.updated_at,
      'tracks', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', t.id, 'title', t.title, 'artist', t.artist, 'feat', t.feat, 'prod', t.prod,
          'duration_sec', t.duration_sec, 'created_at', t.created_at,
          -- los pocos audios viejos guardados dentro de la base (data:) no viajan acá: pesan MB cada uno
          'audio_url', case when t.audio_url like 'http%' then t.audio_url end,
          'original_audio_url', case when t.original_audio_url like 'http%' then t.original_audio_url end,
          'has_audio', coalesce(t.audio_url, '') <> '',
          'cover_url', case when t.cover_url like 'http%' or t.cover_url like '/%' then t.cover_url end,
          'plays', (select count(*) from public.track_plays tp where tp.track_id = t.id),
          'likes', (select count(*) from public.track_likes l where l.track_id = t.id::text)
        ) order by t.order_index, t.created_at)
        from public.tracks t where t.project_id = p.id
      ), '[]'::jsonb)
    ) order by p.created_at desc)
    from public.projects p where p.user_id = p_user
  ), '[]'::jsonb);
end $$;
revoke all on function public.admin_user_library(uuid) from public, anon;
grant execute on function public.admin_user_library(uuid) to authenticated;
