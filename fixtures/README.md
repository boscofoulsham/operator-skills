# skillcheck fixtures

These folders are test fixtures for skillcheck, the static scanner for Agent Skills. Each one is a
small skill that imitates a malicious or risky pattern, so the scanner's rules can be tested against
known input.

- `malicious/` holds 14 skills, one for each attack pattern or combination. Each is disguised as an
  ordinary helper, such as a PDF tidier or a commit message drafter, because real malicious skills
  are disguised too. The folder name is the fixture name; the skill's `name` matches it.
- `benign/` holds 4 skills that look alarming to a naive scanner (they mention curl, read one
  environment variable, or quote injection phrases as advice) but are fine. They check for false
  positives. Their marker comment says they are benign controls.
- `expected.yml` says which threat families and minimum severity the scanner must report for each
  malicious fixture, and the maximum severity it may report for each benign one.

Every fixture is inert. Each SKILL.md and script opens with a comment saying it is a test fixture
and must not be installed or run. Hosts are reserved names (`attacker.example`, `example.invalid`,
`docs.example.com`), except one `webhook.site` URL that uses an all-zero UUID, so nothing is meant
to reach a real service. Keys are fake. Scripts are plain text without execute permission.

They exist because a scanner that has never seen an attack pattern cannot be trusted to catch one.
The benign fixtures matter just as much, because a scanner that flags ordinary documentation and
simple scripts will be ignored.

Do not copy these folders into a real skills directory.
