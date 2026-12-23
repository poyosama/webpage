-- Tablero de tracks: solo canciones subidas en el último mes.
-- (1) la foto diaria ya no elige tracks viejos; (2) lo que muestra la app también los filtra,
--     así el cambio se ve al toque sin esperar a la foto de las 18.
create or replace function public.compute_track_board()
returns int language plpgsql security definer set search_path = public as $$
declare v_period timestamptz := public.track_board_period(); n int;
begin
  if exists (select 1 from public.track_board where period_start = v_period) then return 0; end if;
  insert into public.track_board (period_start, rank, track_id, score, listeners, likers, commenters, plays)
  select v_period, row_number() over (order by s.score desc, s.plays desc, s.created_at desc), s.id, s.score, s.listeners, s.likers, s.commenters, s.plays
  from (
    select t.id, t.created_at,
           coalesce(l.n, 0) as listeners, coalesce(k.n, 0) as likers, coalesce(c.n, 0) as commenters, coalesce(pl.n, 0) as plays,
           coalesce(l.n, 0) + 2 * coalesce(k.n, 0) + 3 * coalesce(c.n, 0) as score
      from public.tracks t
      join public.projects p on p.id = t.project_id
      left join lateral (select count(distinct user_id)::int n from public.track_plays where track_id = t.id and user_id is distinct from p.user_id) l on true
      left join lateral (select count(*)::int n from public.track_plays where track_id = t.id) pl on true
      left join lateral (select count(distinct user_id)::int n from public.track_likes where track_id = t.id::text and user_id is distinct from p.user_id) k on true
      left join lateral (select count(distinct user_id)::int n from public.track_comments where track_id = t.id::text and user_id is distinct from p.user_id) c on true
     where (p.is_public or p.visibility = 'public')
       and coalesce(t.audio_url, '') like 'http%'
       and t.created_at > now() - interval '1 month'
     order by score desc, plays desc, t.created_at desc
     limit 40
  ) s;
  get diagnostics n = row_count;
  delete from public.track_board where period_start < v_period - interval '30 days';
  return n;
end $$;
revoke all on function public.compute_track_board() from public, anon, authenticated;

create or replace function public.track_board_current()
returns table (rank int, track_id uuid, project_id uuid, title text, artist text, cover_url text, project_title text,
               score int, listeners int, likers int, commenters int, period_start timestamptz)
language plpgsql security definer set search_path = public as $$
declare v_period timestamptz := public.track_board_period();
begin
  if not exists (select 1 from public.track_board b where b.period_start = v_period) then
    perform public.compute_track_board();
  end if;
  return query
    select (row_number() over (order by b.rank))::int, t.id, p.id, t.title, t.artist, coalesce(nullif(t.cover_url, ''), p.cover_url), p.title,
           b.score, b.listeners, b.likers, b.commenters, b.period_start
      from public.track_board b
      join public.tracks t on t.id = b.track_id
      join public.projects p on p.id = t.project_id
     where b.period_start = v_period and (p.is_public or p.visibility = 'public')
       and t.created_at > now() - interval '1 month'
     order by b.rank;
end $$;
revoke all on function public.track_board_current() from public;
grant execute on function public.track_board_current() to anon, authenticated;
