import { useNavigation, type NavigatorScreenParams } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

export type TabParams = {
  Home: undefined;
  Applications: undefined;
  Activity: undefined;
  Portals: undefined;
  /** Every other section, like the web sidebar. */
  More: undefined;
};

export type RootStackParams = {
  Main: NavigatorScreenParams<TabParams> | undefined;
  ApplicationDetail: { id: string };
  /** Add, or edit when `id` is given (the full form, same fields as the web). */
  AddApplication: { id?: string } | undefined;
  LogActivity: { day?: string; type?: string } | undefined;
  Inbox: undefined;
  Calendar: undefined;
  Reminders: undefined;
  EditProfile: { name: string; profile: import("./api").CandidateProfile };
  AIConnections: undefined;
  Achievements: undefined;
  Profile: undefined;
  Openings: undefined;
  DailyTasks: undefined;
  Interviews: undefined;
  Analytics: undefined;
  Resumes: undefined;
  Settings: undefined;
  Privacy: undefined;
  Data: undefined;
  Admin: undefined;
  ShareJourney: undefined;
  Contacts: undefined;
  Referrals: undefined;
  Salary: undefined;
  Linkedin: undefined;
  /** Add a step to an application's pay negotiation (picks the application when none is given), or edit step `id`. */
  SalaryStep: { applicationId?: string; id?: string } | undefined;
  /** Add a pay benchmark, or edit one when `id` is given. */
  SalaryBenchmark: { id?: string } | undefined;
  ApplicationQuestions: undefined;
  /** Add a contact, or edit one when `id` is given. */
  ContactEdit: { id?: string } | undefined;
  /** Add a portal, or edit (and its saved login) when `id` is given. */
  PortalEdit: { id?: string } | undefined;
};

/** Typed navigation for any screen (tab screens can reach the root stack). */
export const useNav = () => useNavigation<NativeStackNavigationProp<RootStackParams>>();
