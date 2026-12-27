{
  lib,
  buildNpmPackage,
}:

buildNpmPackage {
  pname = "jobshop-ui-carbon";
  version = "0.1.0";

  src = lib.fileset.toSource {
    root = ./..;
    fileset = lib.fileset.unions [
      ../package.json
      ../package-lock.json
      ../index.html
      ../tsconfig.json
      ../vite.config.ts
      ../public
      ../src
    ];
  };

  npmDepsHash = "sha256-rzXooSs2xBq84xnrAjRzEcYr12lhIK5tI0APOxDUnUI=";

  installPhase = ''
    runHook preInstall
    cp -r dist "$out"
    runHook postInstall
  '';
}
