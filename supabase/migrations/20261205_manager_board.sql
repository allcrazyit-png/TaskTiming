-- Manager mode for the on-site TV board:
-- Requires both the TV board key and a separate manager PIN (stored as sha256 hex)
-- before returning today's per-operator production and defect breakdown.

create table if not exists public.task_timing_manager_pins (
  pin_hash text primary key,
  label text not null default '',
  created_at timestamptz not null default now()
);

alter table public.task_timing_manager_pins enable row level security;
revoke all on table public.task_timing_manager_pins from anon, authenticated;

create or replace function public.task_timing_manager_board(
  p_key text,
  p_pin text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Asia/Taipei')::date;
  v_today_text text := ((now() at time zone 'Asia/Taipei')::date)::text;
  v_operators jsonb;
begin
  if not exists (
    select 1 from public.task_timing_board_keys
    where key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex')
  ) then
    raise exception 'invalid board key' using errcode = '28000';
  end if;

  if not exists (
    select 1 from public.task_timing_manager_pins
    where pin_hash = encode(sha256(convert_to(coalesce(p_pin, ''), 'UTF8')), 'hex')
  ) then
    raise exception 'invalid manager pin' using errcode = '28P01';
  end if;

  with today_records as (
    select
      nullif(btrim(operator_id), '') as op_id,
      coalesce(nullif(btrim(operator_name), ''), nullif(btrim(operator_label), ''), '未命名') as op_name,
      good_count,
      standard_time_seconds,
      efficiency_ratio,
      defect_missing,
      defect_deform,
      defect_appearance,
      defect_other,
      coalesce(nullif(btrim(end_time), ''), to_char(synced_at at time zone 'Asia/Taipei', 'HH24:MI')) as report_time,
      part_number,
      product_name,
      synced_at,
      source_row
    from public.task_timing_records
    where work_date = v_today
  ),
  per_operator as (
    select
      coalesce(op_id, op_name) as op_key,
      max(op_id) as operator_id,
      max(op_name) as operator_name,
      coalesce(sum(good_count), 0)::bigint as good_count,
      coalesce(sum(defect_missing), 0)::bigint as defect_missing,
      coalesce(sum(defect_deform), 0)::bigint as defect_deform,
      coalesce(sum(defect_appearance), 0)::bigint as defect_appearance,
      coalesce(sum(defect_other), 0)::bigint as defect_other,
      coalesce(sum(defect_missing + defect_deform + defect_appearance + defect_other), 0)::bigint as defect_total,
      count(*)::bigint as record_count,
      case
        when coalesce(sum(
          case
            when good_count > 0 and standard_time_seconds > 0 and efficiency_ratio > 0
            then (good_count * standard_time_seconds) / efficiency_ratio
            else 0
          end
        ), 0) > 0
        then round((
          sum(
            case
              when good_count > 0 and standard_time_seconds > 0 and efficiency_ratio > 0
              then good_count * standard_time_seconds
              else 0
            end
          ) /
          sum(
            case
              when good_count > 0 and standard_time_seconds > 0 and efficiency_ratio > 0
              then (good_count * standard_time_seconds) / efficiency_ratio
              else 0
            end
          )
        ) * 100, 1)
        else null
      end as avg_efficiency,
      (array_agg(report_time order by synced_at desc, source_row desc))[1] as last_report_time,
      (array_agg(part_number order by synced_at desc, source_row desc))[1] as last_part_number,
      (array_agg(product_name order by synced_at desc, source_row desc))[1] as last_product_name
    from today_records
    group by coalesce(op_id, op_name)
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'operator_id', coalesce(o.operator_id, ''),
        'operator_name', o.operator_name,
        'good_count', o.good_count,
        'defect_missing', o.defect_missing,
        'defect_deform', o.defect_deform,
        'defect_appearance', o.defect_appearance,
        'defect_other', o.defect_other,
        'defect_total', o.defect_total,
        'record_count', o.record_count,
        'avg_efficiency', o.avg_efficiency,
        'last_report_time', coalesce(o.last_report_time, ''),
        'last_part_number', coalesce(o.last_part_number, ''),
        'last_product_name', coalesce(o.last_product_name, '')
      )
      order by o.good_count desc, o.operator_id asc
    ),
    '[]'::jsonb
  )
  into v_operators
  from per_operator o;

  return jsonb_build_object(
    'today', v_today_text,
    'operators', v_operators
  );
end;
$$;

comment on function public.task_timing_manager_board(text, text) is
  'TV manager view data. Add/rotate PIN with: insert into public.task_timing_manager_pins (pin_hash, label) values (encode(sha256(convert_to(''1234'', ''UTF8'')), ''hex''), ''manager'');';

revoke all on function public.task_timing_manager_board(text, text) from public;
grant execute on function public.task_timing_manager_board(text, text) to anon, authenticated;
