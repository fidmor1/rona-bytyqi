-- RONA BYTYQI — 0007 Site media: public bucket for short background videos
-- (homepage hero). Uploads go through the server, which checks the admin role
-- and the file signature, and writes with the service role.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
      ('site-media', 'site-media', true, 26214400, array['video/mp4', 'video/webm'])
    on conflict (id) do nothing;
  end if;
end $$;
