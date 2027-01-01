-- =============================================================================
-- TailoredPlay — Equal points for equal scores
-- Migration: 012_equal_scores.sql
-- Only replaces submit_party_score of 002. Points already given do not change.
-- =============================================================================

create or replace function public.submit_party_score(
  p_party_id uuid,
  p_game_id uuid,
  p_round_number int,
  p_score_value numeric,
  p_metadata jsonb default '{}'::jsonb
)
returns public.scores
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_points_table int[] := array[100, 80, 65, 50, 40, 30, 25, 20, 15, 10];
  v_row public.scores;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_party_member(p_party_id) then
    raise exception 'Must be a member of the party to submit a score';
  end if;

  insert into public.scores (
    party_id, game_id, user_id, round_number, score_value, party_points, metadata, recorded_at
  )
  values (
    p_party_id, p_game_id, v_uid, greatest(1, p_round_number), p_score_value, 10, coalesce(p_metadata, '{}'::jsonb), now()
  )
  on conflict (party_id, game_id, round_number, user_id)
  do update set
    score_value = excluded.score_value,
    metadata = excluded.metadata,
    recorded_at = now();

  -- Equal scores share a place and its points: 1, 1, 3
  with ranked as (
    select
      id,
      rank() over (order by score_value desc) as rn
    from public.scores
    where party_id = p_party_id and round_number = greatest(1, p_round_number)
  )
  update public.scores s
  set party_points = case
    when r.rn <= array_length(v_points_table, 1) then v_points_table[r.rn]
    else 10
  end
  from ranked r
  where s.id = r.id;

  select * into v_row
  from public.scores
  where party_id = p_party_id
    and game_id = p_game_id
    and round_number = greatest(1, p_round_number)
    and user_id = v_uid;

  return v_row;
end;
$$;
