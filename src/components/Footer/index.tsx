const currentYear = new Date().getUTCFullYear();

export const Footer = () => {
  return (
    <footer className="border-t border-gray-200 bg-gray-50 py-1.5">
      <p className="text-center text-xs text-gray-600">
        © {currentYear} Philips | All Rights Reserved.
      </p>
    </footer>
  );
};
