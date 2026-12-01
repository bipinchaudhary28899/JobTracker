import { Component, type ErrorInfo, type ReactNode } from "react";
import { View } from "react-native";
import { C } from "../theme";
import { BrandIcon } from "./BrandIcon";
import { Text } from "./Typography";
import { Button, Muted } from "./ui";

/** Last-resort screen so a render error never leaves a blank app. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (__DEV__) console.error(error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: "center", justifyContent: "center", padding: 28, gap: 8 }}>
        <BrandIcon name="rejected" size={40} color={C.muted} dot={C.danger} />
        <Text style={{ color: C.text, fontSize: 20, fontWeight: "700", marginTop: 8 }}>Something went wrong</Text>
        <Muted style={{ textAlign: "center" }}>JobTracker hit an unexpected error. Your data is safe on the server.</Muted>
        <Button title="Try again" onPress={() => this.setState({ error: null })} style={{ marginTop: 16, minWidth: 180 }} />
      </View>
    );
  }
}
