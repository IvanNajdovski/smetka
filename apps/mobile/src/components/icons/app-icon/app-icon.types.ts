export enum AppIconEnum {
  Home = 'home',
  Search = 'search',
  Camera = 'camera',
  List = 'list',
  User = 'user',
}

/** a theme token from global.css (light/dark), never a raw color */
export type TAppIconToken = 'foreground' | 'slate' | 'teal' | 'paper';

export interface IAppIconProps {
  name: AppIconEnum;
  token: TAppIconToken;
  size?: number;
}
