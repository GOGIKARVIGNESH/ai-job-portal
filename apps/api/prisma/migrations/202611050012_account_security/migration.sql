BEGIN;
-- Additive use of M1's existing token table; historical records are not rewritten.
CREATE FUNCTION public.account_token_issue(subject uuid, digest text, kind text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF kind NOT IN ('password_reset','email_verification') OR digest !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
 PERFORM 1 FROM public.users WHERE id=subject AND state='active' FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE public.auth_tokens SET used_at=now() WHERE user_id=subject AND purpose=kind AND used_at IS NULL;
 INSERT INTO public.auth_tokens(user_id,token_hash,purpose,expires_at) VALUES(subject,digest,kind,now()+interval '30 minutes');
 RETURN true;
END $$;
CREATE FUNCTION public.account_token_consume(digest text, kind text, new_hash text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE subject uuid; selected_id uuid;
BEGIN
 IF kind NOT IN ('password_reset','email_verification') OR digest !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
 SELECT user_id,id INTO subject,selected_id FROM public.auth_tokens WHERE token_hash=digest AND purpose=kind;
 IF subject IS NULL THEN RETURN false; END IF;
 PERFORM 1 FROM public.users WHERE id=subject AND state='active' FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM public.auth_tokens WHERE id=selected_id AND used_at IS NULL AND expires_at>now() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF kind='password_reset' THEN
  IF new_hash IS NULL OR new_hash NOT LIKE '$argon2id$%' THEN RETURN false; END IF;
  UPDATE public.users SET password_hash=new_hash,updated_at=now() WHERE id=subject;
  DELETE FROM public.sessions WHERE user_id=subject;
 ELSE
  UPDATE public.users SET email_verified_at=COALESCE(email_verified_at,now()),updated_at=now() WHERE id=subject;
 END IF;
 UPDATE public.auth_tokens SET used_at=now() WHERE user_id=subject AND purpose=kind AND used_at IS NULL;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.account_token_issue(uuid,text,text),public.account_token_consume(text,text,text) FROM PUBLIC;
COMMIT;
