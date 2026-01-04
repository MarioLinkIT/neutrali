import { Switch, Match, createSignal } from "solid-js"

import welcome from "@page/welcome"
import info from "@page/info"
import files from "@page/files"
import dialog, { dialogInfo } from "@page/dialog"

export default () => {
  const [page, setPage] = createSignal(0);
  return <>
    {dialog()}
    <div id="body">
      <div id="main" classList={{ blur: dialogInfo().msg ? true : false }}>
        <div id="menu" class="panel">
          <button onClick={() => setPage(0)}>Tester</button>
          <button onClick={() => setPage(1)}>Testcases</button>
          <button onClick={() => setPage(2)}>Info</button>
        </div>
        <div id="content" class="panel">
          <div class="page">
            <Switch>
              <Match when={page() == 0}>
                  {welcome()}
              </Match>
              <Match when={page() == 1}>
                  {files("testcases")}
              </Match>
              <Match when={page() == 2}>
                  {info()}
              </Match>
            </Switch>
          </div>
        </div>
      </div>
    </div>
    </>
}
