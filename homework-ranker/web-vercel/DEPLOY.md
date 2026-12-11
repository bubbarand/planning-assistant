# Deploy
1. Create a Vercel project from `web-vercel/`.
2. Add a Vercel Blob store to the project.
3. Set `APP_PASSWORD` to a strong private password.
4. Confirm `SYNC_TOKEN` is available to functions.
5. Deploy from the Vercel dashboard or your normal Git flow.
6. Set local `APP_URL` to the deployed HTTPS URL.
7. Set local `SYNC_TOKEN` to the same store token.
8. Run `python3 hw.py sync push` on the Mac.
9. Use `python3 hw.py sync pull` before local planning.
