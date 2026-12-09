## Demo submission

- Slug: `demos/<slug>/`
- Model:
- Deployment: local / cloud
- Hardware or provider:
- Passes (honest count including fix passes):

## Checklist

- [ ] Demo lives inside `demos/<slug>/app/` with zero external network URLs or CDN dependencies
- [ ] `prompt.txt` contains the verbatim prompt used to generate the demo
- [ ] `meta.json` reports only measured metrics (unmeasured fields omitted or `null`)
- [ ] `preview.webp` is a valid WebP thumbnail (`<= 350 KB`)
- [ ] Ran `python3 scripts/build_catalog.py --sync-code`
- [ ] Ran `python3 scripts/validate_submission.py demos/<slug> --check-catalog`
- [ ] PR does not modify `CNAME`, `index.html`, `assets/`, `scripts/`, or other demos
