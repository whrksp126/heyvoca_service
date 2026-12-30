#!/bin/bash
# 표준입력의 스크립트를 서버 bash 로 실행. 서버 키가 기존과 다르면 거부한다.
exec ssh -i ~/.ssh/ghmate_server -p 222 -o ConnectTimeout=10 -o StrictHostKeyChecking=yes -o HostKeyAlias='[ghmate.iptime.org]:222' ghmate@origin.ghmate.com 'bash -s'
