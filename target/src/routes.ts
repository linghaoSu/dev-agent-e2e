import type { RouteRecordRaw } from "vue-router";
import HomePage from "./HomePage.vue";
import DetailsPage from "./DetailsPage.vue";

export const routes = [
  { path: "/", name: "home", component: HomePage },
  { path: "/details", name: "details", component: DetailsPage },
] satisfies RouteRecordRaw[];
