name: Auto Sync HSR Bosses & Leak Characters

on:
  schedule:
    - cron: '0 */6 * * *'
  workflow_dispatch:
  push:
    branches:
      - main

permissions:
  contents: write

jobs:
  update-game-data:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
      - run: node extract-bosses.js
      - run: node extract-characters.js
      - run: |
          git config --local user.email "github-actions[bot]@github.com"
          git config --local user.name "github-actions[bot]"
          git add bosses.json characters.json
          if ! git diff --staged --quiet; then
            git commit -m "chore(data): cập nhật Boss và Nhân vật mới ($(date -u +'%Y-%m-%d %H:%M UTC'))"
            git push
          fi
