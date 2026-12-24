create table courses(id uuid primary key default gen_random_uuid(),teacher uuid not null,title text not null, minutes int not null check(minutes between 0 and 240),radius int not null check(radius between 1 and 2000));
create table students(id uuid primary key default gen_random_uuid(),course uuid references courses not null,no text not null,name text not null,unique(course,no),unique(course,id));
create table sessions(id uuid primary key default gen_random_uuid(),course uuid references courses not null,started timestamptz default now(),ended timestamptz,lat float8 not null check(abs(lat)<=90),lng float8 not null check(abs(lng)<=180),unique(course,id));
create unique index open_one on sessions(course) where ended is null;
create table attendance(course uuid not null,meeting uuid not null,student uuid not null,state text not null check(state in ('出席','遲到','請假','缺席')),stamp timestamptz,device text,manual boolean default false,primary key(meeting,student),unique(meeting,device),foreign key(course,student) references students(course,id),foreign key(course,meeting) references sessions(course,id));
alter table courses enable row level security;
alter table students enable row level security;
alter table sessions enable row level security;
alter table attendance enable row level security;
revoke all on courses,students,sessions,attendance from anon,authenticated,public;
grant select on courses,students,sessions,attendance to authenticated;
create policy own on courses for select to authenticated using(teacher=auth.uid());
create policy own on students for select to authenticated using(exists(select from courses c where c.id=course and teacher=auth.uid()));
create policy own on sessions for select to authenticated using(exists(select from courses c where c.id=course and teacher=auth.uid()));
create policy own on attendance for select to authenticated using(exists(select from courses c where c.id=course and teacher=auth.uid()));
do $$ begin if exists(select from pg_publication where pubname='supabase_realtime') then alter publication supabase_realtime add table attendance; end if; end $$;

-- Only the Worker supplies the verified teacher and QR session.
create function public.roll(p jsonb) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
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
 insert into attendance(course,meeting,student,state,manual) values(c.id,s.id,(p->>'student')::uuid,p->>'state',true)
 on conflict(meeting,student) do update set state=excluded.state,manual=true;
else raise exception 'closed'; end if;
return '{}'::jsonb;
end $$;
revoke all on function public.roll(jsonb) from public,anon,authenticated;
grant execute on function public.roll(jsonb) to service_role;
