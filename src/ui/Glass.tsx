// Glass: the desktop's floating surfaces (the navigation, the player, panels) and the phone's bars.
import { platform, token, View, type JSX, type ViewStyle } from "nsh";
import { isPhone } from "./motion";

const major = parseInt(platform.version, 10) || 0;
/** Apple draws Liquid Glass itself from macOS 26 and iOS 26; an opaque fill would hide it, so only older systems get one. */
export const nativeGlass = (platform.os === "macos" || platform.os === "ios") && major >= 26;

/**
 * The material for a view: native glass, or a blurred `glass` fill on systems that do not draw it. `content`: a panel
 * of content on a phone takes the blurred fill even where the system has glass, whose lens there refracts the page's
 * title and controls into the panel's edges; controls and bars keep the glass.
 */
export const glassStyle = (content = false): ViewStyle => {
  const native = nativeGlass && !(content && isPhone);
  return {
    borderCurve: "continuous",
    glassEffect: native ? "regular" : "none",
    backdropFilter: "blur(22px)",
    backgroundColor: native ? undefined : String(token("glass")),
  };
};

/** `panel`: a card of content (`radius-xl`); `capsule`: a bar or a pill, fully round at its ends. */
export function Glass(props: {
  shape?: "panel" | "capsule";
  class?: string;
  style?: ViewStyle;
  children?: JSX.Element;
  testID?: string;
}) {
  return (
    <View
      testID={props.testID}
      class={`border border-glass-edge ${props.shape === "capsule" ? "rounded-full" : "rounded-(--radius-xl)"} ${props.class ?? ""}`}
      style={{ ...glassStyle(props.shape !== "capsule"), ...props.style }}
    >
      {props.children}
    </View>
  );
}
