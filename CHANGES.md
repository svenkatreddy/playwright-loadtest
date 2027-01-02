## 1.1.0
- Add --timeout to kill and report instances that run too long
- Add --delay to stagger the start of concurrent instances
- Report every instance with status, exit code, error, stdout and stderr, plus a summary count
- Exit with code 1 when any instance fails or times out
- Log the start and end of each instance, with an onInstanceLog option when used as a module
- Run the script directly without a shell, so timeouts can stop it and paths with spaces work
- Update dependencies and move CI and npm publish to GitHub Actions

## 1.0.2
- Additional log for start and end each sample

## 1.0.1
- update minor dependency list.

## 1.0.0
- Create initial version of playwright-loadtest