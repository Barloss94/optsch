-- Enable the tested self-service endpoint, retire the former request/approval flow.
GRANT EXECUTE ON FUNCTION public.optsch_execute_account_removal(uuid,text,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.optsch_confirm_account_removal(uuid,text),public.optsch_admin_account_removals() FROM PUBLIC,anon,authenticated;
