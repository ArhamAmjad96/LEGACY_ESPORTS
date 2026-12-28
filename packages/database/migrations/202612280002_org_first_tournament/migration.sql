-- Give every new organization one starter hosting entitlement so an
-- Organization Admin can create their first tournament right away.
-- Additional tournaments still require an approved hosting request
-- (unless unlimited hosting is enabled by the Super Admin).

create or replace function public.create_organization(p_slug text, p_name text, p_bio text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.require_account();
  v_id uuid;
begin
  insert into public.organizations(slug, name, bio, created_by)
    values (p_slug, trim(p_name), trim(coalesce(p_bio, '')), v_actor)
  returning id into v_id;
  insert into public.organization_members(organization_id, user_id, added_by)
    values (v_id, v_actor, v_actor);
  insert into public.hosting_entitlements(organization_id, event_name, granted_by)
    values (v_id, 'First tournament', v_actor);
  perform public.audit('org_admin', 'organization:create', v_id::text, p_slug);
  perform public.audit('org_admin', 'role:org_admin:add', v_actor::text, v_id::text);
  return v_id;
end $$;

revoke execute on function public.create_organization(text,text,text) from public, anon;
grant execute on function public.create_organization(text,text,text) to authenticated;

-- Backfill one starter entitlement for existing organizations that have
-- neither created a tournament nor received any hosting entitlement yet.
insert into public.hosting_entitlements(organization_id, event_name, granted_by)
select o.id, 'First tournament', o.created_by
from public.organizations o
where not o.unlimited_hosting
  and not exists (select 1 from public.tournaments t where t.organization_id = o.id)
  and not exists (select 1 from public.hosting_entitlements e where e.organization_id = o.id);
