#!/bin/bash
# Setup scrip

set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

cd "$SCRIPT_DIR/smartgrid"
if [ ! -d ".git" ]; then
  git init
  git config user.email "demo@example.com"
  git config user.name "Demo User"
  git add .
  git commit -m "Initial SmartGrid project data"
  git checkout -b "release"
  git checkout master
  echo "SmartGrid git repository initialized with branches: master, release"
else
  echo "SmartGrid git repository already initialized"
fi

cd "$SCRIPT_DIR/webapp-backend"
npm install
cd "$SCRIPT_DIR/webapp"
npm install
