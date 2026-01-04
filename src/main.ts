//import style_default from "./styles/default.css" with { type: 'css' };
//import styles_remix from 'remixicon/fonts/remixicon.css' with { type: 'css' };
//import styles from "./styles/styles.css" with { type: 'css' };

import { render } from "solid-js/web";
import index from "./index"

//document.adoptedStyleSheets.push(style_default);
//document.adoptedStyleSheets.push(styles);
//document.adoptedStyleSheets.push(styles_remix);

/*
    Function to set up a system tray menu with options specific to the window mode.
    This function checks if the application is running in window mode, and if so,
    it defines the tray menu items and sets up the tray accordingly.
*/
function setTray() {
    // Tray menu is only available in window mode
    if(window.NL_MODE != "window") {
        console.log("INFO: Tray menu is only available in the window mode.");
        return;
    }

    // Define tray menu items
    let tray = {
        icon: "/resources/icons/trayIcon.png",
        menuItems: [
            {id: "VERSION", text: "Get version"},
            {id: "SEP", text: "-"},
            {id: "QUIT", text: "Quit"}
        ]
    };

    // Set the tray menu
    Neutralino.os.setTray(tray);
}

/*
    Function to handle click events on the tray menu items.
    This function performs different actions based on the clicked item's ID,
    such as displaying version information or exiting the application.
*/
function onTrayMenuItemClicked(event: any) {
    switch(event.detail.id) {
        case "VERSION":
            // Display version information
            Neutralino.os.showMessageBox("Version information",
                `Neutralinojs server: v${window.NL_VERSION} | Neutralinojs client: v${window.NL_CVERSION}`);
            break;
        case "QUIT":
            // Exit the application
            Neutralino.app.exit();
            break;
    }
}

/*
    Function to handle the window close event by gracefully exiting the Neutralino application.
*/
function onWindowClose() {
    Neutralino.app.exit();
}

function getPath(path: string) {
    return path.startsWith('./') ? path.replace('.', window.NL_DATAPATH) : path;
}

async function onWriteFile(event: any) {
   const {file, data} = event.detail;
   try {
        await Neutralino.filesystem.writeFile(getPath(file), data);
    } catch (error) {
        console.error('Write file failed:', JSON.stringify(error));
    }
}

async function onReadFile(event: any) {
   const {file, eventname, id} = event.detail;
   try {
        var data = await Neutralino.filesystem.readFile(getPath(file));
        await Neutralino.events.dispatch(eventname, { id: id, file: file, data: data });
    } catch (error) {
        console.error('Read file failed:', JSON.stringify(error));
    }
}

async function onReadDir(event: any) {
   const {path, eventname, id} = event.detail;
   try {
        var data = await Neutralino.filesystem.readDirectory(getPath(path));
        await Neutralino.events.dispatch(eventname, { id: id, path: path, data: data });
    } catch (error) {
        console.error('Read dir failed:', JSON.stringify(error));
    }
}


function onReady() {
    render(index, document.body);
}

// Initialize Neutralino
Neutralino.init();

// Register event listeners
Neutralino.events.on("trayMenuItemClicked", onTrayMenuItemClicked);
Neutralino.events.on("windowClose", onWindowClose);
Neutralino.events.on("writefile", onWriteFile);
Neutralino.events.on("readfile", onReadFile);
Neutralino.events.on("readdir", onReadDir);

// Conditional initialization: Set up system tray if not running on macOS
if(window.NL_OS != "Darwin") { // TODO: Fix https://github.com/neutralinojs/neutralinojs/issues/615
    setTray();
}

Neutralino.events.on("ready", onReady);
