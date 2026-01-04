
/*
    Function to display information about the Neutralino app.
    This function updates the content of the 'info' element in the HTML
    with details regarding the running Neutralino application, including
    its ID, port, operating system, and version information.
*/
function showInfo() {
  return [
      <div style-marginBottom={"1rem"}>{window.NL_APPID} is running on port {window.NL_PORT} inside {window.NL_OS}</div>,
      <span>server: v{window.NL_VERSION} . client: v{window.NL_CVERSION}</span>
    ];
}

/*
    Function to open the official Neutralino documentation in the default web browser.
*/
function openDocs() {
    Neutralino.os.open("https://neutralino.js.org/docs");
}

/*
    Function to open a tutorial video on Neutralino's official YouTube channel in the default web browser.
*/
function openTutorial() {
    Neutralino.os.open("https://www.youtube.com/c/CodeZri");
}

export default () => {
  return <div id="neutralinoapp">
    <h1>NeutralinoJs</h1>
    <div id="info">{showInfo()}</div>
    <br/>
    <img src="/icons/logo.gif" alt="Neutralinojs" />
    <div>
      <a href="#" onClick={openDocs}>Docs</a> &middot;  
      <a href="#" onClick={openTutorial}>Video tutorial</a>
    </div>
  </div>
}
