import { useNavigation, type NavigatorScreenParams } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

export type TabParams = {
  Home: undefined;
  Applications: undefined;
  Activity: undefined;
  Portals: undefined;
  Profile: undefined;
};

export type RootStackParams = {
  Main: NavigatorScreenParams<TabParams> | undefined;
  ApplicationDetail: { id: string };
  AddApplication: undefined;
  LogActivity: { day?: string } | undefined;
  Inbox: undefined;
  Calendar: undefined;
  Reminders: undefined;
  EditProfile: { name: string; profile: import("./api").CandidateProfile };
  AIConnections: undefined;
};

/** Typed navigation for any screen (tab screens can reach the root stack). */
export const useNav = () => useNavigation<NativeStackNavigationProp<RootStackParams>>();
