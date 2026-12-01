// Roveband: the app root. Loads what the device kept, follows the chosen appearance, picks the shell.
import { appInfo, effect, mount, platform, setColorScheme } from "nsh";
import { Window } from "nsh/desktop";
import { DesktopShell, MobileShell } from "./src/features/shell/Shell";
import { loadLanguage } from "./src/store/language";
import { currentAppearance, libraryLoaded, loadLibrary, savedStation } from "./src/store/library";
import { loadPlace, locateOnFirstLaunch } from "./src/store/location";
import { restoreLastStation } from "./src/store/player";
import "./src/store/media";
import { checkForUpdates, takesPackages } from "./src/store/updates";

loadLanguage();
loadPlace();
loadLibrary().then(() => {
  // Nothing kept yet is a first launch: it opens on the station nearest to the listener.
  if (savedStation()) restoreLastStation();
  else locateOnFirstLaunch();
});

effect(() => {
  if (libraryLoaded()) setColorScheme(currentAppearance());
});

// A release build checks once after start and only says a new version is there: nothing downloads until the
// listener taps Update.
if (!appInfo().development && takesPackages()) setTimeout(checkForUpdates, 3000);

mount(() => <Window id="main">{platform.desktop ? <DesktopShell /> : <MobileShell />}</Window>);
