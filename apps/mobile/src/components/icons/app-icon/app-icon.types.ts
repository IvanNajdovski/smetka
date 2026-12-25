export enum AppIconEnum {
  Close = 'close',
  ChevronDown = 'chevron-down',
  ChevronLeft = 'chevron-left',
  ChevronRight = 'chevron-right',
  Check = 'check',
  Basket = 'basket',
  Cart = 'cart',
  More = 'more',
  Tag = 'tag',
  Pin = 'pin',
  Map = 'map',
  Store = 'store',
  Home = 'home',
  Search = 'search',
  Camera = 'camera',
  Info = 'info',
  List = 'list',
  User = 'user',
  Photo = 'photo',
  QrCode = 'qrCode',
  QueueList = 'queueList',
  Squares = 'squares',
  Heart = 'heart',
  /** Heroicons 24/solid: drawn filled */
  HeartSolid = 'heartSolid',
  Receipt = 'receipt',
  Bell = 'bell',
  BellSlash = 'bellSlash',
}

/** a theme token from global.css (light/dark), never a raw color */
export type TAppIconToken = 'foreground' | 'ink' | 'slate' | 'teal' | 'paper';

export interface IAppIconProps {
  name: AppIconEnum;
  token: TAppIconToken;
  size?: number;
}
