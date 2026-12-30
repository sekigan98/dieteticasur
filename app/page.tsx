import type {Metadata} from 'next';
import Storefront from '../components/Storefront';
import {homeTitle,homeDescription} from '../lib/local-presence.mjs';

export const metadata:Metadata={
  title:homeTitle,
  description:homeDescription,
  alternates:{canonical:'/'},
};

export default function Home() { return <Storefront />; }
