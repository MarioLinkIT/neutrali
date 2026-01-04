export function time() {
  return (new Date()).valueOf().toString();
}

export function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}