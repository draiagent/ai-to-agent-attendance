-- Apply before deploying the matching Worker. The previous Worker keeps working on this schema.
alter table attendance add column history jsonb not null default '[]';

create or replace function public.roll(p jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare op text:=p->>'op'; t uuid:=(p->>'teacher')::uuid; c courses; s sessions; u students; a attendance; d float8; st text;
begin
if op='join' then
 select * into s from sessions where id=(p->>'meeting')::uuid and ended is null for update;
 if not found then raise exception 'closed'; end if;
 select * into c from courses where id=s.course;
 select * into u from students where course=c.id and no=p->>'no' and name=p->>'name';
 if not found then raise exception 'identity'; end if;
 d:=6371000*acos(least(1,greatest(-1,sin(radians(s.lat))*sin(radians((p->>'lat')::float8))+cos(radians(s.lat))*cos(radians((p->>'lat')::float8))*cos(radians(s.lng-(p->>'lng')::float8)))));
 if d>c.radius or p->>'lat' is null or p->>'lng' is null then raise exception 'outside'; end if;
 select * into a from attendance where meeting=s.id and student=u.id;
 if found then return jsonb_build_object('state','已有紀錄，請洽老師'); end if;
 if exists(select from attendance where meeting=s.id and device=p->>'device') then raise exception 'device'; end if;
 st:=case when now()>=s.started+make_interval(mins=>c.minutes) then '遲到' else '出席' end;
 insert into attendance values(c.id,s.id,u.id,st,now(),p->>'device',false);
 return jsonb_build_object('state',st);
end if;
if t is null then raise exception 'denied'; end if;
if op='list' then return coalesce((select jsonb_agg(x order by x.title) from courses x where teacher=t),'[]'); end if;
if op='create' then
 insert into courses(teacher,title,minutes,radius) values(t,p->>'title',(p->>'minutes')::int,(p->>'radius')::int) returning * into c;
 insert into students(course,no,name) select c.id,x->>0,x->>1 from jsonb_array_elements(p->'rows') x;
 return to_jsonb(c);
end if;
select * into c from courses where id=(p->>'course')::uuid and teacher=t;
if not found then raise exception 'denied'; end if;
if op='delete' then
 perform 1 from sessions where course=c.id for update;
 if exists(select from sessions where course=c.id and ended is null) then raise exception 'open'; end if;
 if p->>'title' is distinct from c.title then raise exception 'title'; end if;
 delete from attendance where course=c.id;
 delete from sessions where course=c.id;
 delete from students where course=c.id;
 delete from courses where id=c.id;
 return '{}'::jsonb;
end if;
if op='start' then
 insert into sessions(course,lat,lng) values(c.id,(p->>'lat')::float8,(p->>'lng')::float8) returning * into s;
 return to_jsonb(s);
end if;
if op='board' then
 return jsonb_build_object('students',(select jsonb_agg(x order by x.no) from students x where course=c.id),
 'sessions',coalesce((select jsonb_agg(x order by x.started desc) from sessions x where course=c.id),'[]'),
 'records',coalesce((select jsonb_agg(to_jsonb(x)-'device') from attendance x where course=c.id),'[]'));
end if;
select * into s from sessions where course=c.id and id=(p->>'meeting')::uuid for update;
if not found then raise exception 'denied'; end if;
if op='close' and s.ended is null then
 update sessions set ended=now() where id=s.id;
 insert into attendance(course,meeting,student,state) select c.id,s.id,id,'缺席' from students where course=c.id on conflict do nothing;
elsif op='edit' then
 select * into a from attendance where meeting=s.id and student=(p->>'student')::uuid;
 st:=case when found then a.state else '未到' end;
 if st is distinct from p->>'state' then
  insert into attendance(course,meeting,student,state,manual,history)
  values(c.id,s.id,(p->>'student')::uuid,p->>'state',true,jsonb_build_array(jsonb_build_object('at',now(),'by',t,'from',st,'to',p->>'state')))
  on conflict(meeting,student) do update set state=excluded.state,manual=true,history=attendance.history||excluded.history;
 end if;
else raise exception 'closed'; end if;
return '{}'::jsonb;
end $$;
