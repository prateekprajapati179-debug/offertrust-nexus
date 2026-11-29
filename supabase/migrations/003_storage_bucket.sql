-- OFFERTRUST NEXUS: Private Storage Bucket 'offer-documents' & Object Policies

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'offer-documents',
  'offer-documents',
  FALSE,
  10485760,
  ARRAY['application/pdf', 'image/png', 'image/jpeg']
)
ON CONFLICT (id) DO UPDATE SET
  public = FALSE,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['application/pdf', 'image/png', 'image/jpeg'];

-- Only authenticated users can upload into their own user-ID prefix: <auth.uid()>/...
CREATE POLICY offer_documents_bucket_insert_own ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'offer-documents'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Only uploader or administrators can directly read storage objects; others must receive backend-authorized signed URLs
CREATE POLICY offer_documents_bucket_select_own_or_admin ON storage.objects
  FOR SELECT USING (
    bucket_id = 'offer-documents'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

CREATE POLICY offer_documents_bucket_delete_admin_only ON storage.objects
  FOR DELETE USING (
    bucket_id = 'offer-documents'
    AND public.is_admin()
  );
