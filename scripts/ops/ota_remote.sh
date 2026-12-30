#!/bin/bash
# ota_remote.sh <채널> <플랫폼> <버전> <list|use|put> [id] — prod 백엔드 컨테이너 안에서 ota_upload.py 실행(put 은 tar 를 표준입력으로)
B=$(base64 < /Users/whrksp126/other/project/heyvoca/heyvoca_app/scripts/ota_upload.py | tr -d '\n')
exec ssh -i ~/.ssh/ghmate_server -p 222 -o ConnectTimeout=10 -o StrictHostKeyChecking=yes -o HostKeyAlias='[ghmate.iptime.org]:222' ghmate@origin.ghmate.com "docker exec -i heyvoca_back_prod python3 -c \"import base64;exec(base64.b64decode('$B'))\" $*"
