# perflab

- Read `Map.md` when you need orientation in the codebase.
- The production practice list is the Google Doc
  https://docs.google.com/document/d/11-a7p97brGB12-jObPUOZW29dyeoUDg877JJpCgItys/edit
  and `exercises/full.rndl` mirrors it as plain text, without formatting. The doc is the
  source of truth: when the two differ, update `full.rndl` from the doc. When you change
  one, make the same change in the other. In the doc, insert plain text only and leave
  its formatting alone.
- What a card shows the user depends on both the doc and the deployed app version: many
  cards only name a task (`ExFingered4oc.tags(...)`) whose behaviour lives in the code.
  When the user reports how a card renders, the deployed build may still lack local
  commits — check that before changing code.
- Deploy the app with `./deploy deploy` (takes about a minute). It runs `npm run build`, rsyncs
  `dist/` into `~/raitis/code/haskell/blag/perflab`, and commits and pushes that repo
  (GitHub Pages, served at https://raitis.veinbahs.lv/perflab/). The Pages build takes about a
  minute after the push (`gh run list -R siers/siers.github.io`); then `npm run prod:hash`
  prints the live build's hash, which is the deployed commit. The sync server deploys on its own: `server/deploy.sh`.
- Don't commit unless the user asks for it in that request. The one exception: refreshing
  `full.rndl` from the doc may be committed on its own, as `full.rndl: sync from doc`.
