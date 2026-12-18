import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

// Decorative grocery tote on the empty list.
export const BasketArt = () => (
  <Svg width="100%" height="100%" viewBox="0 0 150 154" accessible={false}>
    <Ellipse cx="78" cy="141" rx="58" ry="7" fill="#092d28" />
    <Circle cx="82" cy="78" r="64" fill="#1a5547" />
    <Path
      d="M16 53h10m-5-5v10m103-28h14m-7-7v14M123 119h10m-5-5v10"
      stroke="#d9f8cf"
      strokeWidth="2.5"
      strokeLinecap="round"
    />
    <Path fill="#f6bb57" d="M53 93Q12 8 39 7Q55 2 74 85Z" />
    <Path stroke="#ffdf93" strokeLinecap="round" strokeWidth="5" d="m32 28 14-9M37 43l14-9M43 58l14-9" />
    <Path
      d="M89 83Q66 39 85 15Q108 35 89 83M93 73Q100 16 122 37Q135 52 93 73M99 78Q125 45 139 62Q141 82 99 78"
      fill="#8cce86"
    />
    <Path d="M94 84l21-41M91 75l-5-48m13 51 30-11" stroke="#247557" strokeWidth="2.5" />
    <Path d="M56 52l7-10V30h14v12l7 10v40H56Z" fill="#fff8e5" />
    <Path fill="#62c7b5" d="M61 27h18v7H61zM56 57h28v20H56z" />
    <Circle cx="108" cy="69" r="17" fill="#fb7351" />
    <Path d="M108 55q-1-13-14-11 4 12 14 11" fill="#4da875" />
    <Path d="M24 73h104l-10 64H35Z" fill="#f1cb8a" />
    <Path d="M24 73h81l-5 64H35Z" fill="#ffdfab" />
    <Path d="M105 73l12 52 11-52" fill="#d79b54" />
    <Path d="M46 84c0 34 40 34 40 0" fill="none" stroke="#1b5545" strokeWidth="5" strokeLinecap="round" />
  </Svg>
);
