#!/bin/sh
# Prints a release's notes: the section of CHANGELOG.md for the version in the tag.
#   .github/release-notes.sh v2.0.0      → the "## [2.0.0] - <date>" section
# A pre-release (v2.1.0-rc.1) without its own section gets the "## [Unreleased]" section.
# Fails if there's nothing to print, so a release can't go out without its notes.
set -eu

tag=${1:?usage: release-notes.sh <tag>}
version=${tag#v}
changelog=$(dirname "$0")/../CHANGELOG.md

section() {
    awk -v heading="## [$1]" '
        /^## \[/ { if (on) exit; on = (index($0, heading) == 1); next }
        /^\[[^]]+\]: / { if (on) exit }
        on
    ' "$changelog" | sed -e '/./,$!d'
}

notes=$(section "$version")
case "$version" in
    *-*) [ -n "$notes" ] || notes=$(section Unreleased) ;;
esac

if [ -z "$notes" ]; then
    echo "CHANGELOG.md has no section for $version: add one headed \"## [$version] - <date>\"." >&2
    exit 1
fi
# The changelog's links are relative to the repository: on the release's page they must
# point into it, at this tag.
repository=${GITHUB_REPOSITORY:-shubranshugupta/authentication}
printf '%s\n' "$notes" | sed -E "s#\]\(([^):#]+)([)#])#](https://github.com/$repository/blob/$tag/\1\2#g"
