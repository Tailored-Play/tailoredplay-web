U=${BASE:-http://localhost:3055}   # run against a private copy only: the upload probe writes a file
echo "-- headers"; curl -sI $U/ | grep -iE 'x-powered|content-security|x-frame|x-content|referrer|strict'; 
echo "-- presign traversal"; curl -s -XPOST $U/api/admin/r2-presign -H 'content-type: application/json' -d '{"slug":"../../other","fileName":"x.js"}'; echo
echo "-- upload unauth"; echo probe>probe.txt; curl -s -XPOST $U/api/admin/local-upload -F slug=probe -F fileName=evil.html -F 'file=@probe.txt'; echo
echo "-- webhook unsigned MP"; curl -s -XPOST "$U/api/webhooks/payment?provider=mercadopago" -d '{"user_id":"u1","plan_type":"lifetime"}'; echo
echo "-- webhook LS no signature"; curl -s -XPOST "$U/api/webhooks/payment?provider=lemonsqueezy" -d '{"meta":{"custom_data":{"user_id":"u1","plan_type":"lifetime"}}}'; echo
echo "-- webhook bogus plan"; curl -s -XPOST "$U/api/webhooks/payment" -d '{"user_id":"u1","plan_type":"nonsense"}'; echo
echo "-- checkout anon"; curl -s -XPOST $U/api/checkout -H 'content-type: application/json' -d '{"userId":"someone-else","planType":"lifetime","provider":"mercadopago"}'; echo
echo "-- build headers"; for f in Build.wasm Build.data Build.framework.js Build.loader.js; do echo $f; curl -sI $U/builds/abyssal-relics/$f | grep -iE '^HTTP|content-type|cache-control|content-encoding|content-length'; done
echo "-- 404 / robots"; for p in robots.txt sitemap.xml manifest.webmanifest privacy terms; do echo "$p $(curl -s -o /dev/null -w '%{http_code}' $U/$p)"; done
curl -s $U/ | grep -oE '<meta[^>]*(og:|twitter:)[^>]*>' | head -3
echo "-- home JS bytes (gzip)"; curl -s $U/ | grep -oE '/_next/static/[^"\\]+\.js' | sort -u | while read j; do curl -s -H 'accept-encoding: gzip' "$U$j" | wc -c; done | awk '{s+=$1}END{print s/1024 " KB over " NR " files"}'
